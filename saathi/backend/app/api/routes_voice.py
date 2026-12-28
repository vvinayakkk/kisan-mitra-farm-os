import logging
from collections.abc import AsyncIterator
from typing import Annotated

import orjson
from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent import eyes, live, scene, spoken, tools, touch
from app.agent import trail as steps
from app.agent.turn import Turn, TurnInput
from app.api.deps import ContainerDep, UserDep, VoiceUserDep
from app.core.ratelimit import TokenBucket
from app.domain import crops
from app.providers.errors import ProviderNotConfigured, ProviderUnavailable
from app.services import doctor, farm, push
from app.services.container import Container
from app.services.life import around
from app.store import Doc
from app.voice.greetings import greeting
from app.voice.languages import resolve

router = APIRouter(prefix="/v1", tags=["voice"])
MAX_AUDIO = 6 * 1024 * 1024
MAX_IMAGE = 4 * 1024 * 1024
IMAGE_HEADS = {"image/jpeg": b"\xff\xd8\xff", "image/png": b"\x89PNG\r\n\x1a\n"}


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    language: str = "en-IN"


class RunRequest(BaseModel):
    type: str = Field(max_length=40)
    input: dict[str, object] = Field(default_factory=dict)


@router.post("/voice/turn")
async def turn(
    user: VoiceUserDep,
    c: ContainerDep,
    language: Annotated[str, Form()] = "",
    text: Annotated[str | None, Form()] = None,
    speak: Annotated[bool, Form()] = True,
    screen: Annotated[str, Form(max_length=20)] = "home",
    form: Annotated[str, Form(max_length=20)] = "",
    crop: Annotated[str, Form(max_length=30)] = "",
    seen: Annotated[str, Form(max_length=2000)] = "",
    page: Annotated[str, Form(max_length=20)] = "",
    controls: Annotated[str, Form(max_length=40000)] = "",
    step: Annotated[int, Form(ge=0, le=6)] = 0,
    before: Annotated[str, Form(max_length=1500)] = "",
    trail: Annotated[str, Form(max_length=6000)] = "",
    shown: Annotated[str, Form(max_length=4000)] = "",
    sight: Annotated[str, Form(max_length=10)] = "",
    shows: Annotated[str, Form(max_length=600)] = "",
    inside: Annotated[str, Form(max_length=3000)] = "",
    points: Annotated[str, Form(max_length=4000)] = "",
    audio: Annotated[UploadFile | None, File()] = None,
    frame: Annotated[UploadFile | None, File()] = None,
) -> StreamingResponse:
    sound = await audio.read(MAX_AUDIO + 1) if audio else None
    if sound is not None and len(sound) > MAX_AUDIO:
        raise HTTPException(413, "Recording too long")
    if sound is None and not (text and text.strip()):
        raise HTTPException(422, "Send audio or text")
    picture = await frame.read(MAX_IMAGE + 1) if frame else None
    if picture is not None and (len(picture) > MAX_IMAGE or not picture.startswith(IMAGE_HEADS["image/jpeg"])):
        raise HTTPException(415, "Send the picture as a JPEG")
    data = TurnInput(
        user=user,
        language=resolve(language or user.get("language")).code,
        text=text if sound is None else None,
        audio=sound,
        mime=(audio.content_type if audio else None) or "audio/webm",
        speak=speak,
        screen=screen if f"page_{screen}" in spoken.table("en") else "home",
        form=form,
        crop=crop if crop in crops.BY_ID else "",
        seen=seen,
        page=page if f"page_{page}" in spoken.table("en") else "",
        controls=touch.read(controls),
        trail=steps.read(trail),
        step=step,
        before=before,
        shown=scene.parts(shown),
        frame=picture,
        sight=sight if sight in live.KINDS else "",
        shows=shows,
        inside=touch.opened(inside),
        points=scene.parts(points),
    )
    return StreamingResponse(
        _ndjson(Turn(c, data).run()),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.post("/voice/speak")
async def speak(body: SpeakRequest, _: VoiceUserDep, c: ContainerDep) -> Response:
    return await _audio(c, body.text, resolve(body.language).code, "private, max-age=86400")


@router.get("/voice/greeting")
async def greet(c: ContainerDep, language: str = "en-IN", first: bool = False) -> Response:
    code = resolve(language).code
    return await _audio(c, greeting(code, first), code, "public, max-age=86400")


@router.get("/voice/greeting/text")
async def greet_text(language: str = "en-IN", first: bool = False) -> dict[str, str]:
    code = resolve(language).code
    return {"language": code, "text": greeting(code, first)}


async def _audio(c: ContainerDep, text: str, language: str, cache: str) -> Response:
    audio = await c.tts.speak(text, language)
    if not audio:
        raise HTTPException(503, "Voice is unavailable. You can read the reply on screen.")
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": cache})


@router.post("/tools/run")
async def run_tool(body: RunRequest, user: VoiceUserDep, c: ContainerDep) -> dict[str, object]:
    """The same tools the voice uses, for buttons on the pages."""
    ctx = tools.Context(
        c,
        user,
        await farm.snapshot(c.store, user),
        user.get("language") or "en-IN",
        keep=body.type not in tools.LOOKUPS,
    )
    result = await tools.run(ctx, {**body.input, "type": body.type})
    if " not done: " in result.fact:
        raise HTTPException(422, result.fact.split(" not done: ", 1)[1])
    return {"card": result.card, "ui": result.ui, "fact": result.fact}


@router.get("/cards")
async def cards(user: UserDep, c: ContainerDep) -> list[Doc]:
    return await c.store.find("cards", user_id=user["id"], limit=60)


@router.get("/messages")
async def messages(user: UserDep, c: ContainerDep) -> list[Doc]:
    rows = await c.store.find("messages", user_id=user["id"], limit=60)
    return sorted(rows, key=lambda row: row.get("ts", 0))


@router.post("/cards/{card_id}/{step}")
async def decide(card_id: str, step: str, user: UserDep, c: ContainerDep) -> Doc:
    card = await c.store.get("cards", card_id)
    if not card or card["user_id"] != user["id"]:
        raise HTTPException(404, "Card not found")
    if step == "confirm":
        return await tools.confirm(c, user, card)
    if step == "undo":
        return await tools.undo(c, card)
    if step == "dismiss":
        return await c.store.put("cards", {**card, "status": "dismissed"})
    raise HTTPException(404, "Unknown step")


async def _warn(c: Container, scan: Doc) -> None:
    """Farmers within 30 km who grow the same crop hear that a disease is near, without a name or a place."""
    for uid in await around.neighbours(c.store, scan):
        owner = await c.store.get("users", uid) or {}
        lang = resolve(owner.get("language")).code
        name = f"{crops.label(scan['crop'], lang)}: {spoken.farm_words(lang, scan['problem'])}"
        await push.send(c, uid, name, spoken.say(lang, "near_push"), "near")


class LiveRequest(BaseModel):
    language: str = Field("", max_length=10)
    handle: str = Field("", max_length=600)
    slow: bool = False


LIVE_LIMIT = TokenBucket(capacity=30, refill_per_second=1 / 120)


@router.post("/call/live")
async def call_live(body: LiveRequest, user: UserDep, c: ContainerDep) -> Doc:
    """A pass for one live call. Without it the phone keeps to the ordinary camera call."""
    if not LIVE_LIMIT.allow(user["id"]):
        raise HTTPException(429, "Too many calls. Please wait a few minutes.")
    language = body.language or user.get("language") or ""
    try:
        return await live.ticket(
            c.settings.gemini_api_key, live.setup(user, c.settings.live_model, language, body.handle, body.slow)
        )
    except (ProviderUnavailable, ProviderNotConfigured) as error:
        raise HTTPException(503, "The live call is not available now") from error


@router.post("/call/look")
async def call_look(
    user: VoiceUserDep, c: ContainerDep, image: Annotated[UploadFile, File()], language: Annotated[str, Form()] = ""
) -> Doc:
    """A glance at the live camera; nothing is kept."""
    data = await image.read(MAX_IMAGE + 1)
    if len(data) > MAX_IMAGE or not data.startswith(IMAGE_HEADS["image/jpeg"]):
        raise HTTPException(415, "Send the picture as a JPEG")
    if not c.groq.configured:
        raise HTTPException(503, "AI key not set (GROQ_API_KEYS)")
    try:
        return await eyes.look(c.groq, c.settings.vision_model, data, language or user.get("language") or "")
    except ProviderUnavailable as error:
        raise HTTPException(503, "Could not read the picture, please retry") from error


@router.post("/doctor/photo")
async def photo(
    user: VoiceUserDep,
    c: ContainerDep,
    later: BackgroundTasks,
    image: Annotated[UploadFile, File()],
    crop: Annotated[str, Form(max_length=30)] = "",
    language: Annotated[str, Form()] = "",
) -> Doc:
    data = await image.read(MAX_IMAGE + 1)
    mime = (image.content_type or "image/jpeg").split(";")[0]
    if len(data) > MAX_IMAGE:
        raise HTTPException(413, "Photo too large")
    if mime not in IMAGE_HEADS or not data.startswith(IMAGE_HEADS[mime]):
        raise HTTPException(415, "Choose a JPEG or PNG photo")
    if not c.groq.configured:
        raise HTTPException(503, "AI key not set (GROQ_API_KEYS)")
    lang = resolve(language or user.get("language"))
    try:
        found = await doctor.examine(c.groq, c.settings.vision_model, data, mime, lang, crops.resolve(crop))
    except ProviderUnavailable as error:
        raise HTTPException(503, "Could not read the photo, please retry") from error
    if not found["plant"]:
        return found
    scan = await doctor.keep(c.store, user, found)
    if scan.get("problem"):
        later.add_task(_warn, c, scan)
    return {**found, "id": scan["id"], "day": scan.get("created_at")}


async def _ndjson(events: AsyncIterator[dict[str, object]]) -> AsyncIterator[bytes]:
    try:
        async for event in events:
            yield orjson.dumps(event) + b"\n"
    except Exception:
        # The farmer must hear that it failed; a broken stream looks like silence on the phone.
        logging.getLogger("uvicorn.error").exception("turn failed")
        yield orjson.dumps({"type": "error", "code": "failed"}) + b"\n"

"""Pages built on the farmer's own facts, from crop loss claims to the season story."""

import base64
from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from app.agent import life, tools
from app.api.deps import ContainerDep, UserDep, VoiceUserDep
from app.core.clock import today
from app.core.ids import new_id
from app.providers.errors import ProviderUnavailable
from app.services import farm, push
from app.services.doctor import _json
from app.services.life import around, bills, family, keepsake, labels, losses, replay, satellite, trucks, voices
from app.store import Doc
from app.voice.languages import resolve

router = APIRouter(prefix="/v1/life", tags=["life"])
MAX_IMAGE = 4 * 1024 * 1024


async def _context(c: ContainerDep, user: Doc, *, keep: bool = False) -> tools.Context:
    return tools.Context(c, user, await farm.snapshot(c.store, user), resolve(user.get("language")).code, keep=keep)


async def _photo(image: UploadFile, limit: int) -> bytes:
    data = await image.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "Photo too large")
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(415, "Choose a JPEG photo")
    return data


class Bill(BaseModel):
    crop: str = Field(max_length=40)
    quantity: float = Field(gt=0, le=100000)
    rate: float = Field(gt=0, le=1000000)
    paid: float | None = Field(None, ge=0)
    mandi: str = Field("", max_length=60)
    trader: str = Field("", max_length=60)
    day: str = Field("", max_length=10)
    cuts: list[Doc] = Field(default_factory=list, max_length=12)
    key: str = Field("", pattern=r"^[\w-]{0,60}$")


class Say(BaseModel):
    crop: str | None = None
    price: float | None = Field(None, gt=0, le=1000000)
    reason: Literal["quality", "other_mandi", "wait", "bulk", ""] = ""
    accept: bool = False
    fresh: bool = False


class NewTruck(BaseModel):
    crop: str
    qty: float = Field(gt=0, le=100)
    day: str = ""
    mandi: str = Field("", max_length=60)


class Load(BaseModel):
    qty: float = Field(gt=0, le=100)


class Invite(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    relation: str = Field("", max_length=20)
    sees: list[str] = Field(default_factory=list, max_length=4)


class Code(BaseModel):
    code: str = Field(min_length=6, max_length=16)


class Sees(BaseModel):
    sees: list[str] = Field(default_factory=list, max_length=4)


class FamilyTask(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    day: str = ""


class Answers(BaseModel):
    crop: str
    answers: list[int] = Field(max_length=6)


async def _read(c: ContainerDep, image: bytes, ask: str) -> Doc:
    if not c.groq.configured:
        raise HTTPException(503, "AI key not set (GROQ_API_KEYS)")
    url = f"data:image/jpeg;base64,{base64.b64encode(image).decode()}"
    payload = {
        "model": c.settings.vision_model,
        "temperature": 0,
        "max_completion_tokens": 900,
        "reasoning_effort": "none",
        "messages": [
            {
                "role": "user",
                "content": [{"type": "text", "text": ask}, {"type": "image_url", "image_url": {"url": url}}],
            }
        ],
    }
    try:
        return _json(await c.groq.complete(payload)) or {}
    except ProviderUnavailable as error:
        raise HTTPException(503, "Could not read the photo, please retry") from error


@router.get("/claims")
async def claims(user: UserDep, c: ContainerDep) -> Doc:
    ctx = tools.Context(c, user, {"crops": [], "fields": []}, "en-IN")
    rows = [life.loss_view(ctx, row) for row in await keepsake.every(c.store, user, "claims")]
    return {
        "rows": rows,
        "causes": losses.CAUSES,
        "shots": losses.SHOTS,
        "window": losses.WINDOW,
        "source": losses.SOURCE,
    }


@router.post("/bill/photo")
async def bill_photo(user: VoiceUserDep, c: ContainerDep, image: Annotated[UploadFile, File()]) -> Doc:
    language = resolve(user.get("language"))
    read = await _read(c, await _photo(image, MAX_IMAGE), bills.READ.replace("{language}", language.name))
    if not read.get("bill"):
        return {"bill": False, "seen": str(read.get("seen") or "")[:300]}
    return await _bill(user, c, read, str(read.get("seen") or "")[:300])


@router.post("/bill")
async def bill(body: Bill, user: UserDep, c: ContainerDep) -> Doc:
    return await _bill(user, c, body.model_dump(), "", body.key)


async def _bill(user: Doc, c: ContainerDep, raw: Doc, seen: str, key: str = "") -> Doc:
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    found = bills.check(c.market, raw, here, user.get("state") or "")
    ctx = tools.Context(c, user, {"crops": [], "fields": []}, resolve(user.get("language")).code)
    saved = await keepsake.put(
        c.store, user, "bills", key or new_id("bil")[-8:].replace("-", "x"), {**found, "seen": seen}
    )
    return {**saved, "bill": True, "say": life.bill_lines(ctx, found)}


@router.post("/label/photo")
async def label_photo(user: VoiceUserDep, c: ContainerDep, image: Annotated[UploadFile, File()]) -> Doc:
    language = resolve(user.get("language"))
    read = await _read(c, await _photo(image, MAX_IMAGE), labels.READ.replace("{language}", language.name))
    if not read.get("label"):
        return {"label": False, "seen": str(read.get("seen") or "")[:300]}
    ctx = await _context(c, user)
    grown = list(dict.fromkeys([*(row["crop"] for row in ctx.farm["crops"]), *(user.get("crops") or [])]))
    keep = (
        "kind",
        "name",
        "maker",
        "active",
        "batch",
        "made",
        "expiry",
        "licence",
        "triangle",
        "crops",
        "dose",
        "dose_unit",
        "dose_per",
        "wait_days",
        "seen",
    )
    clean = {key: read.get(key) for key in keep}
    clean = {
        key: value[:300]
        if isinstance(value, str)
        else [str(item)[:60] for item in value[:12]]
        if isinstance(value, list)
        else value
        if isinstance(value, int | float)
        else None
        for key, value in clean.items()
    }
    found = labels.check({**clean, "photo": True}, grown)
    saved = await keepsake.put(
        c.store, user, "labels", new_id("lab")[-8:].replace("-", "x"), {**found, "day": today().isoformat()}
    )
    return {**saved, "label": True, "say": life.label_lines(ctx, found)}


@router.get("/haggle")
async def haggle_now(user: UserDep, c: ContainerDep) -> Doc:
    return {"game": await keepsake.one(c.store, user, "haggle", "now")}


@router.post("/haggle")
async def haggle(body: Say, user: UserDep, c: ContainerDep) -> Doc:
    ctx = await _context(c, user)
    if body.fresh:
        old = await keepsake.one(c.store, user, "haggle", "now")
        if old and not old["done"]:
            await keepsake.put(c.store, user, "haggle", "now", {**old, "done": "walk"})
    try:
        game, _ = await life.haggle_step(ctx, tools.crops.resolve(body.crop), body.price, body.reason, body.accept)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    return {"game": game}


@router.get("/radio")
async def radio(user: UserDep, c: ContainerDep) -> Doc:
    ctx = await _context(c, user)
    sky, near = await life._sky(ctx), await around.reports(c.store, user)
    return {"parts": voices.radio(c.market, user, ctx.farm, sky, near, ctx.language), "day": today().isoformat()}


@router.get("/crop")
async def crop_talk(user: UserDep, c: ContainerDep, crop: str = "") -> Doc:
    ctx = await _context(c, user)
    grown = [row for row in ctx.farm["crops"]]
    chosen = next((row for row in grown if row["id"] == crop or row["crop"] == crop), grown[0] if grown else None)
    if not chosen:
        return {"talk": None, "crops": []}
    sky, near = await life._sky(ctx), await around.reports(c.store, user)
    talk = voices.crop_says(chosen, sky, near, ctx.farm["tasks"], ctx.language)
    return {
        "talk": talk,
        "crops": [{"id": row["id"], "crop": row["crop"]} for row in grown],
        "sky": sky["now"]["sky"] if sky else None,
    }


async def _field(c: ContainerDep, user: Doc, field: str) -> Doc:
    rows = await c.store.find("fields", user_id=user["id"], limit=20)
    chosen = next((row for row in rows if row["id"] == field), rows[0] if rows else None)
    if not chosen:
        raise HTTPException(404, "Mark your field first")
    return chosen


@router.get("/satellite")
async def satellite_now(user: UserDep, c: ContainerDep, field: str = "") -> Doc:
    chosen = await _field(c, user, field)
    found = await satellite.watch(c.store, chosen)
    ctx = tools.Context(c, user, {"crops": [], "fields": []}, resolve(user.get("language")).code)
    return {**found, "field": chosen["id"], "name": chosen["name"], "say": life.health_lines(ctx, found)}


@router.get("/satellite/{year}")
async def satellite_year(year: int, user: UserDep, c: ContainerDep, field: str = "") -> Doc:
    if not satellite.FIRST_YEAR <= year <= today().year:
        raise HTTPException(404, "No pictures of that year")
    return await satellite.year(c.store, await _field(c, user, field), year)


@router.get("/near")
async def near(user: UserDep, c: ContainerDep) -> Doc:
    return await around.reports(c.store, user)


@router.post("/photos")
async def add_photo(
    user: UserDep,
    c: ContainerDep,
    image: Annotated[UploadFile, File()],
    about: Annotated[str, Form(pattern=r"^[a-z_]{2,20}$")] = "walk",
    lat: Annotated[float | None, Form(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Form(ge=-180, le=180)] = None,
) -> Doc:
    saved = await keepsake.add_photo(c.store, user, await _photo(image, keepsake.HEAVIEST), about, lat, lon)
    return {key: saved[key] for key in ("id", "at", "lat", "lon")}


@router.get("/photos/{photo_id}")
async def photo(photo_id: str, user: UserDep, c: ContainerDep) -> Response:
    found = await c.store.get("photos", photo_id)
    if not found or found["user_id"] != user["id"]:
        raise HTTPException(404, "Not found")
    return Response(
        base64.b64decode(found["data"]), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=604800"}
    )


@router.post("/walk/finish")
async def finish_walk(user: UserDep, c: ContainerDep) -> Doc:
    walk = await keepsake.one(c.store, user, "walk", "now")
    if not walk:
        raise HTTPException(404, "No walk is going on")
    result = await life._finish(await _context(c, user, keep=True), walk)
    return {"card": result.card}


@router.get("/trucks")
async def truck_list(user: UserDep, c: ContainerDep) -> Doc:
    return {
        "rows": await trucks.browse(c.store, user),
        "vehicles": [{"name": name, "room": room, "rate": rate} for name, room, rate in trucks.VEHICLES],
    }


@router.post("/trucks")
async def new_truck(body: NewTruck, user: UserDep, c: ContainerDep) -> Doc:
    crop = tools.crops.resolve(body.crop)
    if not crop:
        raise HTTPException(422, "Unknown crop")
    try:
        pool = await trucks.create(
            c.store, c.market, user, crop, body.qty, tools._day(body.day) if body.day else None, body.mandi
        )
    except (LookupError, ValueError) as error:
        raise HTTPException(409, str(error)) from error
    return trucks.shown(pool, user)


@router.post("/trucks/{pool_id}/join")
async def join_truck(pool_id: str, body: Load, user: UserDep, c: ContainerDep) -> Doc:
    try:
        _, pool = await trucks.join(c.store, user, pool_id, body.qty)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    if pool["user_id"] != user["id"]:
        await push.send(
            c, pool["user_id"], user.get("name") or "Farmer", f"+{body.qty:g} quintal, {pool['mandi']}", "truck"
        )
    return trucks.shown(pool, user)


@router.post("/trucks/{pool_id}/leave")
async def leave_truck(pool_id: str, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    try:
        await trucks.leave(c.store, user, pool_id)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    return {"ok": True}


@router.get("/family")
async def family_list(user: UserDep, c: ContainerDep) -> Doc:
    return await family.view(c.store, user)


@router.post("/family")
async def invite(body: Invite, user: UserDep, c: ContainerDep) -> Doc:
    try:
        link = await family.invite(c.store, user, body.name, body.relation, body.sees)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    return {key: link[key] for key in ("id", "code", "until", "name", "sees")}


@router.post("/family/join")
async def join_family(body: Code, user: VoiceUserDep, c: ContainerDep) -> Doc:
    try:
        link = await family.join(c.store, user, body.code)
    except (LookupError, ValueError) as error:
        raise HTTPException(404, str(error)) from error
    return {"id": link["id"], "farmer": link["farmer"]}


@router.put("/family/{link_id}")
async def change_family(link_id: str, body: Sees, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    return await _change(link_id, user, c, body.sees, False)


@router.delete("/family/{link_id}")
async def end_family(link_id: str, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    return await _change(link_id, user, c, None, True)


async def _change(link_id: str, user: Doc, c: ContainerDep, sees: list[str] | None, end: bool) -> dict[str, bool]:
    try:
        await family.change(c.store, user, link_id, sees, end)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    return {"ok": True}


@router.post("/family/{link_id}/tasks")
async def family_task(link_id: str, body: FamilyTask, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    """A family member adds work to the farmer's calendar; the farmer is told."""
    try:
        link, owner = await family.allowed(c.store, user, link_id, "work")
        day = tools._day(body.day)
    except (LookupError, ValueError) as error:
        raise HTTPException(404, str(error)) from error
    await farm.add_task(c.store, owner, f"{body.title} ({link['name']})", max(day, today()), "07:00")
    await push.send(c, owner["id"], link["name"], body.title, "calendar")
    return {"ok": True}


@router.get("/school")
async def school_list(user: UserDep, c: ContainerDep, crop: str = "") -> Doc:
    ctx = await _context(c, user)
    chosen = tools.crops.resolve(crop) or ctx.main_crop or "wheat"
    return {
        "crop": chosen,
        "rows": await life.lessons_for(ctx, chosen),
        "at": await keepsake.one(c.store, user, "school_at", "now"),
    }


@router.post("/school/{lesson_id}")
async def school_done(lesson_id: str, body: Answers, user: UserDep, c: ContainerDep) -> Doc:
    ctx = await _context(c, user)
    row = next(
        (row for row in await life.lessons_for(ctx, tools.crops.resolve(body.crop)) if row["id"] == lesson_id), None
    )
    if not row:
        raise HTTPException(404, "No such lesson")
    mark = life.school.judge(row, body.answers)
    await keepsake.put(
        c.store, user, "school", lesson_id, {**mark, "badge": mark["badge"] or row["badge"], "day": today().isoformat()}
    )
    return mark


@router.get("/replay")
async def look_back(user: UserDep, c: ContainerDep, crop: str = "") -> Doc:
    entries = await c.store.find("entries", user_id=user["id"], limit=500)
    return replay.season(
        c.market, user, sorted(entries, key=lambda row: row["day"], reverse=True), tools.crops.resolve(crop)
    )


@router.get("/story")
async def story(user: UserDep, c: ContainerDep, crop: str = "") -> Doc:
    return {"story": await keepsake.story(c.store, user, crop)}

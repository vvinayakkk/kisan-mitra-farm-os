"""What the camera shows: one quick look, a full reading of a bill or a label, and the talk about a live picture."""

import base64

from app.agent import life
from app.agent.tools import Context
from app.core.clock import today
from app.core.ids import new_id
from app.domain import crops
from app.providers.groq import Groq
from app.services import doctor
from app.services.life import bills, keepsake, labels
from app.store import Doc
from app.voice.languages import resolve

THINGS = (
    "plant",
    "insect",
    "label",
    "bill",
    "soil",
    "water",
    "animal",
    "machine",
    "paper",
    "produce",
    "person",
    "other",
)
LOOK = """An Indian farmer points a phone camera at something on the farm. Say what the middle of the picture shows.
Return only JSON:
{{"thing": "plant|insect|label|bill|soil|water|animal|machine|paper|produce|person|other|unclear",
"name": "what it is, 1 to 4 words in {language}", "crop": "english crop name or empty",
"sight": "sick|pest|dry|wet|weed|broken|good|note",
"seen": "what is really visible, one short sentence in {language}",
"tip": "only if the picture is dark, blurred or too far: one short instruction in {language}, else empty",
"bbox_2d": [x1, y1, x2, y2]}}
label = packet or bottle of pesticide, seed or fertiliser. bill = handwritten or printed sale slip.
sight: sick for spots, yellowing or rot on a plant, pest for insects or their holes, broken for damaged pipes, pumps or
fences, good for a healthy plant, note for anything else. Coordinates run from 0 to 1000 around that one thing."""
TALK = """You are Mitra, a warm Indian farm friend on a live camera call. The picture is what the farmer's camera shows at this
moment. Every sentence you say is in {language}, in its own script, the way farmers speak it.
First line: one tag and nothing else.
[sick] the farmer asks what is wrong with a plant, leaf, fruit or insect in the picture, what it is suffering from or how to treat it
[label] the farmer asks if a pesticide, seed or fertiliser packet in the picture is good, safe, allowed or genuine, or to check it
[bill] the farmer asks to check a sale slip in the picture or if it is right
[do] the farmer asks to save, note, plan, remind, open, call, sell or change something, or asks for prices, weather, schemes or their records
[say] everything else: what a thing is, one word, date or number printed in the picture, counting, comparing, how to use or fix it,
and every question about one amount or detail on a slip or packet, or on one whose check is already in the talk above
After [do], write one English line that names what the camera shows, so the work can use it, and stop.
After [label] or [bill], stop; the full check follows by itself.
After [sick], write one short sentence in {language} on the marks you see, without naming a disease or saying if it is healthy; the check follows.
After [say], answer the question itself first, in one to three short spoken sentences.
Rules: talk about what is really in this picture; name the colour, shape or place on it that you mean. When the thing asked about
is not in view, or it is dark or blurred, say how to move the camera. Never give a pesticide dose or a price from
memory. Never say that you are looking at a photo or that you are an AI. No lists, no symbols."""


async def read(groq: Groq, model: str, image: bytes, ask: str, most: int = 900) -> Doc:
    payload = {
        "model": model, "temperature": 0, "max_completion_tokens": most, "reasoning_effort": "none",
        "messages": [{"role": "user", "content": [{"type": "text", "text": ask}, _picture(image)]}],
    }  # fmt: skip
    return doctor._json(await groq.complete(payload))


def _picture(image: bytes) -> Doc:
    return {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{base64.b64encode(image).decode()}"}}


async def look(groq: Groq, model: str, image: bytes, language: str) -> Doc:
    """One glance, fast enough to repeat while the camera moves."""
    seen = await read(groq, model, image, LOOK.format(language=resolve(language).name), 260)
    box = doctor._box(seen, *doctor.stretch(image))
    thing = seen.get("thing") if seen.get("thing") in THINGS else "unclear"
    return {
        "thing": thing,
        "name": str(seen.get("name") or "")[:40],
        "crop": crops.resolve(str(seen.get("crop") or "")),
        "sight": seen.get("sight") if seen.get("sight") in keepsake.PINS else "note",
        "seen": str(seen.get("seen") or "")[:140],
        "tip": str(seen.get("tip") or "")[:90],
        "box": box if thing != "unclear" else None,
    }


def talk(ctx: Context, image: bytes, facts: str, history: list[Doc]) -> list[Doc]:
    """The messages for one spoken question about the live picture."""
    past = [{"role": row["role"], "content": row["text"][:300]} for row in history[-6:]]
    system = f"{TALK.format(language=resolve(ctx.language).name)}\n\nWhat you know:\n{facts[:3500]}"
    return [
        {"role": "system", "content": system}, *past,
        {"role": "user", "content": [{"type": "text", "text": ctx.said}, _picture(image)]},
    ]  # fmt: skip


async def bill(ctx: Context, image: bytes) -> Doc:
    name = resolve(ctx.language).name
    found = await read(ctx.c.groq, ctx.c.settings.vision_model, image, bills.READ.replace("{language}", name))
    seen = str(found.get("seen") or "")[:300]
    return await checked(ctx, found, seen) if found.get("bill") else {"bill": False, "seen": seen}


async def checked(ctx: Context, raw: Doc, seen: str = "", key: str = "") -> Doc:
    found = bills.check(ctx.c.market, raw, ctx.here, ctx.user.get("state") or "")
    key = key or new_id("bil")[-8:].replace("-", "x")
    say = life.bill_lines(ctx, found)
    saved = await keepsake.put(ctx.c.store, ctx.user, "bills", key, {**found, "seen": seen, "say": say})
    return {**saved, "bill": True, "say": say}


PRINTED = (
    "kind", "name", "maker", "active", "batch", "made", "expiry", "licence", "triangle", "crops", "dose", "dose_unit",
    "dose_per", "wait_days", "seen",
)  # fmt: skip


async def label(ctx: Context, image: bytes) -> Doc:
    name = resolve(ctx.language).name
    found = await read(ctx.c.groq, ctx.c.settings.vision_model, image, labels.READ.replace("{language}", name))
    if not found.get("label"):
        return {"label": False, "seen": str(found.get("seen") or "")[:300]}

    def tidy(value: object) -> object:
        if isinstance(value, str):
            return value[:300]
        if isinstance(value, list):
            return [str(item)[:60] for item in value[:12]]
        return value if isinstance(value, int | float) else None

    grown = list(dict.fromkeys([*(row["crop"] for row in ctx.farm["crops"]), *(ctx.user.get("crops") or [])]))
    result = labels.check({**{key: tidy(found.get(key)) for key in PRINTED}, "photo": True}, grown)
    key = new_id("lab")[-8:].replace("-", "x")
    saved = await keepsake.put(ctx.c.store, ctx.user, "labels", key, {**result, "day": today().isoformat()})
    return {**saved, "label": True, "say": life.label_lines(ctx, result)}


def options(model: str) -> Doc:
    return {"model": model, "temperature": 0.4, "max_completion_tokens": 260, "reasoning_effort": "none"}

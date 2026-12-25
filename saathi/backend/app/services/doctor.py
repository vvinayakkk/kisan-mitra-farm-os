"""Crop photo check. Returns boxes in thousandths of the image so the app can draw them at any size."""

import asyncio
import base64
import json
import re
import struct
from datetime import timedelta
from pathlib import Path

from app.core.clock import today
from app.domain import crops, geo
from app.providers.groq import Groq
from app.store import Doc, DocumentStore
from app.voice.languages import Language

PATH = Path(__file__).parent.parent / "domain" / "diseases.json"
DISEASES: list[Doc] = json.loads(PATH.read_text(encoding="utf-8")) if PATH.exists() else []
BY_ID = {disease["id"]: disease for disease in DISEASES}

PROMPT = """You are a careful plant doctor in India. Look at the photo{hint}.
First name the crop from the leaf shape, edge and veins: long narrow leaf with parallel veins is a cereal, toothed lobed soft
leaf is tomato or potato, broad lobed leaf is cotton or okra. Then pick a problem that really occurs on that crop.
Return only JSON:
{{"plant": true or false, "crop": "english crop name or empty", "healthy": true or false,
"problem": "standard English name of the most likely disease, pest or deficiency, or empty",
"others": ["up to 2 other possible problems"],
"confidence": 0-100, "severity": "mild|moderate|severe|none", "affected": percent of visible leaf area 0-100,
"seen": "one sentence in {language}: what you can see in this photo that supports the answer",
"retake": "one short sentence in {language} asking for a better photo, or empty"}}
If it is not a plant, set plant false and leave the rest empty. Do not guess when the photo is unclear: lower confidence.
"""

PLACES = """Find the damaged spots, dead or discoloured patches and insects on this plant, the clearest first, at most 6.
Return only JSON: {{"regions": [{{"label": "what is seen, 2-4 words in {language}", "bbox_2d": [x1, y1, x2, y2]}}]}} with coordinates from 0 to 1000 of
width and height, tight around each one."""


def _json(text: str) -> Doc:
    match = re.search(r"\{.*\}", re.sub(r"<think>.*?</think>", "", text, flags=re.S), re.S)
    try:
        value = json.loads(match.group(0)) if match else {}
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def stretch(image: bytes) -> tuple[float, float]:
    """The vision model measures both directions against the longer side of the photo; these factors undo that."""
    at = 2
    while image[:2] == b"\xff\xd8" and at + 9 < len(image) and image[at] == 0xFF:
        if image[at + 1] in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack(">HH", image[at + 5 : at + 9])
            return (max(width, height) / width, max(width, height) / height) if width and height else (1.0, 1.0)
        at += 2 + int.from_bytes(image[at + 2 : at + 4])
    return 1.0, 1.0


def _box(region: object, wide: float = 1.0, tall: float = 1.0) -> Doc | None:
    raw = region.get("bbox_2d") or region.get("box") if isinstance(region, dict) else None
    if not isinstance(raw, list) or len(raw) != 4:
        return None
    try:
        x1, y1, x2, y2 = (
            min(1000.0, max(0.0, float(value) * by)) for value, by in zip(raw, (wide, tall) * 2, strict=True)
        )
    except (TypeError, ValueError):
        return None
    if x2 - x1 < 8 or y2 - y1 < 8:
        return None
    return {"label": str(region.get("label") or "")[:40], "x": x1, "y": y1, "w": x2 - x1, "h": y2 - y1}


def cited(disease: Doc, crop: str | None) -> Doc:
    """The entry with the page that covers it on this crop, when the official source has one."""
    page = disease.get("sources", {}).get(crop)
    return {**{key: value for key, value in disease.items() if key != "sources"}, "source": page or disease["source"]}


VAGUE = {"bacterial", "fungal", "leaf", "spot", "brown", "yellow", "black", "white", "fruit", "root", "stem", "viru"}


def _name(text: str) -> set[str]:
    plants = {word.removesuffix("s") for crop in crops.BY_ID.values() for word in geo.plain(crop["name"]).split()}
    return (
        {word.removesuffix("s") for word in geo.plain(text).split() if len(word) > 2}
        - plants
        - {"disease", "pulse", "the", "and"}
    )


def match(name: str, crop: str | None) -> Doc | None:
    """The reviewed entry for the same problem on the same crop. A near name is a different disease, so it does not count."""
    said = _name(name)
    found = []
    for disease in DISEASES:
        own = _name(disease["name"])
        shared = said & own
        same = shared and shared in (said, own) and (len(shared) > 1 or not shared <= VAGUE)
        if same and (not crop or crop in disease["crops"]):
            found.append((len(shared) / len(said | own), disease))
    return cited(max(found, key=lambda row: row[0])[1], crop) if found else None


def search(text: str, crop: str | None = None) -> list[Doc]:
    words = {word for word in geo.plain(text).split() if len(word) > 3}
    rows = []
    for disease in DISEASES:
        blob = geo.plain(" ".join([disease["name"], *disease["symptoms"]]))
        points = sum(word[:6] in blob for word in words) + (2 if crop and crop in disease["crops"] else 0)
        if points and not (crop and crop not in disease["crops"]):
            rows.append((points, disease))
    return [cited(disease, crop) for _, disease in sorted(rows, key=lambda row: -row[0])[:4]]


async def examine(groq: Groq, model: str, image: bytes, mime: str, language: Language, crop: str | None) -> Doc:
    hint = f". The farmer may have picked {crops.label(crop)}, which can be wrong; trust the leaf" if crop else ""
    url = f"data:{mime};base64,{base64.b64encode(image).decode()}"

    async def ask(text: str) -> Doc:
        content = [{"type": "text", "text": text}, {"type": "image_url", "image_url": {"url": url}}]
        payload = {
            "model": model, "messages": [{"role": "user", "content": content}], "temperature": 0.1,
            "max_completion_tokens": 1000, "reasoning_effort": "none",
        }  # fmt: skip
        return _json(await groq.complete(payload))

    seen, places = await asyncio.gather(
        ask(PROMPT.format(language=language.name, hint=hint)),
        ask(PLACES.format(language=language.name)),
        return_exceptions=True,
    )
    if isinstance(seen, BaseException):
        raise seen
    regions = [] if isinstance(places, BaseException) else places.get("regions") or []
    if not seen or not seen.get("plant"):
        return {"plant": False, "retake": str(seen.get("retake") or "")}
    found_crop = crops.resolve(str(seen.get("crop") or "")) or crop
    healthy = bool(seen.get("healthy")) and not seen.get("problem")
    known = None if healthy else match(str(seen.get("problem") or ""), found_crop)
    boxes = [box for box in (_box(region, *stretch(image)) for region in regions[:6]) if box]
    return {
        "plant": True,
        "crop": found_crop,
        "healthy": healthy,
        "problem": known["name"] if known else str(seen.get("problem") or ""),
        "others": [str(other) for other in (seen.get("others") or [])[:2]],
        "confidence": max(0, min(99, int(seen.get("confidence") or 0))),
        "severity": seen.get("severity") if seen.get("severity") in ("mild", "moderate", "severe") else "none",
        "affected": max(0, min(100, int(seen.get("affected") or 0))),
        "boxes": [] if healthy else boxes,
        "seen": str(seen.get("seen") or "")[:400],
        "retake": str(seen.get("retake") or "")[:200],
        "care": known,
    }


async def nearby(store: DocumentStore, user: Doc) -> list[Doc]:
    """Problems other farmers photographed in the same district in the last three weeks, counted without names."""
    if not user.get("district"):
        return []
    since = (today() - timedelta(days=21)).isoformat()
    counts: dict[tuple[str, str], int] = {}
    for scan in await store.find("scans", status="saved", limit=400):
        same = scan.get("district") == user["district"] and scan["user_id"] != user["id"]
        if same and scan.get("problem") and scan.get("created_at", "") >= since:
            key = (scan.get("crop") or "", scan["problem"])
            counts[key] = counts.get(key, 0) + 1
    return [
        {"crop": crop, "problem": problem, "count": n}
        for (crop, problem), n in sorted(counts.items(), key=lambda i: -i[1])[:6]
    ]

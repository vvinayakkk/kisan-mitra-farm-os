"""What happened in the app just before: pages opened, buttons pressed, boxes opened and messages shown."""

import json
import re
from contextlib import suppress

from app.agent import spoken
from app.domain import crops
from app.store import Doc

LIMIT = 16
PURPOSE = {
    "home": "day ahead, farm, quick questions",
    "market": "crop prices, trend chart, where to sell, search by crop or mandi",
    "land": "3D farm, satellite, slope, soil, crop growing day by day",
    "mark": "draw land on the map",
    "doctor": "plant photo check, symptoms, treatments, old checks",
    "exchange": "farmer market: buy, sell, rent, workers, swap, offers",
    "schemes": "government schemes, who can get them, documents, contacts",
    "weather": "hours, seven days, spray and water advice",
    "crops": "crop guide, stages, start a crop",
    "calendar": "daily work, tasks",
    "forms": "government forms filled by voice, PDF",
    "diary": "farm notes",
    "money": "income, expense, profit, download",
    "alerts": "price alerts",
    "tools": "fertiliser, loan, land units, water, profit calculators",
    "profile": "own details, language, data, account",
    "play": "watch the 3D characters move, sounds",
    "price": "one crop's price today, its trend, mandis near you, where to sell",
}
WORDS = {
    "page": "opened {text}", "tap": 'the farmer pressed "{text}"', "voice": 'Mitra pressed "{text}" for the farmer',
    "set": "filled {text}", "opened": 'the box "{text}" opened', "said": 'the app showed "{text}"',
}  # fmt: skip


def read(raw: str) -> list[Doc]:
    """The phone's list, cleaned; anything odd is dropped."""
    rows: object = []
    with suppress(ValueError):
        rows = json.loads(raw) if raw else []
    kept = []
    for row in rows if isinstance(rows, list) else []:
        if isinstance(row, dict) and row.get("kind") in WORDS and isinstance(row.get("ago"), int | float):
            text = re.sub(r"\s+", " ", str(row.get("text") or "")).strip()[:100]
            kept.append({"kind": row["kind"], "text": text, "page": str(row.get("page") or "")[:20], "ago": row["ago"]})
    return kept[-LIMIT:]


def name(place: str, language: str = "en-IN") -> str:
    """A page in words, such as "the price page, Onion"."""
    route, _, crop = place.partition(" ")
    if f"page_{route}" not in spoken.table("en"):
        return route
    page = spoken.say(language, f"page_{route}")
    return f"{page}, {crops.label(crop, language)}" if crop in crops.BY_ID else page


def _when(seconds: float) -> str:
    if seconds < 60:
        return "just now"
    minutes = round(seconds / 60)
    return f"{minutes} min ago" if minutes < 60 else f"{round(minutes / 60)} h ago"


def describe(rows: list[Doc], language: str = "en-IN") -> str:
    lines = []
    for row in rows:
        text = name(row["text"], language) if row["kind"] == "page" else row["text"]
        lines.append(f"{WORDS[row['kind']].format(text=text)} ({_when(row['ago'])})")
    return "; ".join(lines)


def been(rows: list[Doc], now: str) -> list[str]:
    """Pages open before this one, latest first, each once."""
    pages = [row["text"] for row in reversed(rows) if row["kind"] == "page"]
    return [page for page in dict.fromkeys(pages) if page != now][:4]


def last_press(rows: list[Doc], language: str) -> str:
    """The last press by finger and what came of it."""
    at = next((i for i in range(len(rows) - 1, -1, -1) if rows[i]["kind"] in ("tap", "voice")), None)
    return describe(rows[at : at + 4], language) if at is not None else ""

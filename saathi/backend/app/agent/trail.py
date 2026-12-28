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
    "claim": "crop loss report for insurance: photos, 72 hour clock, 14447",
    "bill": "check a mandi sale bill: sums, cuts, fair rate, photo",
    "haggle": "practise bargaining with a pretend trader",
    "label": "check a pesticide, seed or fertiliser packet by photo or name: banned, last date, crop",
    "health": "field from the satellite: weak sides, change, past years",
    "near": "crop diseases reported by farmers nearby",
    "walk": "walk the field, pins, photos, tasks",
    "radio": "own farm radio show",
    "talk": "the crop talks about itself",
    "story": "film of the season, and what waiting to sell would have paid",
    "truck": "shared trucks, sell together",
    "family": "family members who see the farm",
    "school": "short lessons, quiz, badges",
    "price": "one crop's price today, its trend, mandis near you, where to sell",
}
ASKS = {
    "home": "today's work, any crop's price, the weather, a photo check of a sick plant",
    "market": "the price of any crop, the best mandi to sell at, an alert when a price goes above a figure",
    "land": "mark land on the map, how the soil or slope is, how the crop will look on a later day",
    "mark": "find the farmer's place on the map, add a corner, clear and start again",
    "doctor": "take a photo of a leaf, what a spot or insect is, how much spray for one tank",
    "exchange": "put a crop up for sale, find a tractor on rent, find workers nearby, make an offer",
    "schemes": "which schemes fit the farmer, compare two schemes, tick a paper as ready, mark one as applied",
    "weather": "whether to spray today, when rain comes, whether to water this week",
    "crops": "start a crop, what to do at this stage, compare two crops",
    "calendar": "add work for a day, show the week or month, mark work as done, move late work to today",
    "forms": "open a form, fill it by talking, make the PDF",
    "diary": "write a note, find an old note, when a crop was last sprayed",
    "money": "add an expense or a sale, show the profit, set a budget, note who owes money",
    "alerts": "set a price alert, change it, pause it",
    "tools": "how much fertiliser or seed, a loan instalment, change bigha to acres, pump cost",
    "profile": "change the name, village, land or crops, change the language",
    "play": "make the character dance, turn it around, change it",
    "claim": "report that hail or water destroyed a crop, how many hours are left, mark the report as sent",
    "bill": "take a photo of a bill, check a weight, rate and cuts, how the rate was that day",
    "haggle": "offer a price, give a reason such as clean crop, take the deal, start again with another crop",
    "label": "take a photo of a packet, whether a medicine is banned, whether it suits the crop",
    "health": "which side of the field is weak, what changed since the last picture, show a past year",
    "near": "which disease is close, how far it is, what to do for the own crop",
    "walk": "start the walk, pin sick plants or standing water here, finish the walk",
    "radio": "play the show, skip to prices, play it again",
    "talk": "how the crop feels, whether it is thirsty, when to cut it",
    "story": "play the film, save it, what waiting to sell would have paid",
    "truck": "start a shared truck, join one with a weight, leave it",
    "family": "add a family member, change what they see, stop sharing",
    "school": "start a lesson, answer the question, how many badges there are",
    "price": "how the price moved this month, where to sell, an alert for this crop",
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

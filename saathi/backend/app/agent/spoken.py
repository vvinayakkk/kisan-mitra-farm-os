"""Spoken answers built from real results, so every number the farmer hears is the number on the card."""

import hashlib
import json
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

from app.core.clock import today
from app.domain import crops
from app.store import Doc

FOLDER = Path(__file__).parent / "phrases"
EXACT = {"money", "harvest", "alert", "crop"}
SAVED = {"task", "money", "diary", "harvest", "alert", "done", "crop"}


@lru_cache
def table(code: str) -> dict[str, str]:
    path = FOLDER / f"{code}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def say(language: str, key: str, **values: object) -> str:
    text = table(language.split("-")[0]).get(key) or table("en")[key]
    return text.format(**values)


def money(value: float) -> str:
    whole = str(abs(round(value)))
    head, tail = whole[:-3], whole[-3:]
    groups = []
    while head:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return ",".join([*groups, tail])


def day(language: str, value: str) -> str:
    when = date.fromisoformat(value[:10])
    word = {0: "today", 1: "tomorrow", 2: "overmorrow"}.get((when - today()).days)
    return say(language, word) if word else say(language, "date", date=when.day, month=say(language, f"m{when.month}"))


def _date(language: str, value: str) -> str:
    when = date.fromisoformat(value[:10])
    return f"{when.day} {say(language, f'm{when.month}')}"


def hour(language: str, value: str) -> str:
    clock, minute = int(value[:2]), value[3:5]
    part = "am" if 4 <= clock < 12 else "noon" if 12 <= clock < 16 else "pm" if 16 <= clock < 20 else "night"
    shown = str((clock - 1) % 12 + 1) + (f":{minute}" if minute not in ("", "00") else "")
    return say(language, part, hour=shown)


def _held(language: str, label: str, value: str) -> str:
    """What a field holds, the way it is said: a date and a time need no name."""
    if re.fullmatch(r"\d{4}-\d\d-\d\d", value):
        return _date(language, value)
    return hour(language, value) if re.fullmatch(r"\d\d:\d\d", value) else f"{label} {value}"


def farm_words(language: str, text: str) -> str:
    code = language.split("-")[0]
    return text if code == "en" else _farm_words(code).get(hashlib.md5(text.encode()).hexdigest()[:7], text)


@lru_cache
def _farm_words(code: str) -> dict[str, str]:
    path = FOLDER.parent.parent / "domain" / "words" / f"{code}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def mandi(name: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"\bAPMC\b|\(.*?\)", " ", name)).strip() or name


def _row(language: str, row: Doc) -> str:
    name = row.get("title") or row.get("text") or row.get("problem") or row.get("item") or row.get("name")
    crop = crops.label(row["crop"], language) if row.get("crop") else ""
    if row.get("direction"):
        return f"{crop} {money(row['price'])}"
    parts = [farm_words(language, str(name)) if name else crop, day(language, row["day"]) if row.get("day") else ""]
    amount = row.get("amount") or row.get("price")
    return ", ".join(part for part in [*parts, money(amount) if amount else ""] if part)


def _managed(card: Doc, language: str) -> list[str]:
    """Lines for lists, removals, offers, land and papers."""
    d, kind = card["data"], card["kind"]
    if card["status"] == "undone":
        return []
    if kind == "form" and d.get("paper"):
        return [say(language, "paper")]
    if kind == "contact" and len(d["rows"]) == 1:
        return [say(language, "call", name=farm_words(language, d["rows"][0]["name"]))]
    if kind == "camera":
        return [say(language, "camera")]
    if kind == "list":
        if not d["rows"]:
            return [say(language, "nearby_none" if d["what"] == "disease_nearby" else "list_none")]
        return [say(language, "list_some", count=d["total"]), "; ".join(_row(language, r) for r in d["rows"][:3]) + "."]
    if kind == "removed":
        return [say(language, "removed")]
    if kind == "file":
        return [say(language, "file")]
    if kind == "offers":
        if len(d["rows"]) == 1:
            row = d["rows"][0]
            return [say(language, f"offer_{row['status']}", item=farm_words(language, row["item"]))]
        return [say(language, "offers_some" if d["rows"] else "offers_none", count=len(d["rows"]))]
    if kind == "land":
        soil = farm_words(language, str(d["soil"]).replace("_", " "))
        extra = [say(language, "land_soil", soil=soil, ph=d["ph"])] if d.get("soil") else []
        return [say(language, "land", acres=f"{d['acres']:g}"), *extra]
    if kind == "profit":
        first = say(language, "profit", crop=crops.label(d["crop"], language), acres=f"{d['acres']:g}",
                    yield_=f"{d['yield']:g}", cost=money(d["cost"]))  # fmt: skip
        if d["gain"] is None:
            return [first]
        key = "profit_loss" if d["gain"] < 0 else "profit_gain"
        return [first, say(language, key, price=money(d["price"]), gain=money(abs(d["gain"])))]
    return []


def plainly(card: Doc) -> bool:
    """Replies the model may not reword: it would call an old price today's, or name a disease nobody matched."""
    return (
        bool(card["data"].get("say"))
        or card["kind"] in EXACT
        and bool(card.get("undo"))
        or dated(card)
        or card["kind"] == "symptoms"
        and not card["data"]["rows"][0].get("sure")
    )


def dated(card: Doc) -> bool:
    """True when the price on a card is from an earlier day, so the reply must not call it today's."""
    data = card["data"]
    row = data["rows"][0] if card["kind"] == "price" else data["best"] if card["kind"] == "sell" else None
    return bool(row) and row["day"] < today().isoformat()


def _dated(row: Doc, language: str) -> list[str]:
    """Says which day a price is from, unless it is today's."""
    return [] if row["day"] >= today().isoformat() else [say(language, "price_day", day=_date(language, row["day"]))]


def lines(card: Doc, language: str) -> list[str]:
    """Sentences for one card; empty when the card needs the model to explain it."""
    kind, data = card["kind"], card["data"]

    def tell(key: str, **values: object) -> str:
        return say(language, key, **values)

    crop = crops.label(data["crop"], language) if data.get("crop") else ""
    if card["status"] == "undone":
        return [tell("undo")]
    if data.get("say"):
        return list(data["say"])
    if kind == "price":
        rows = data["rows"]
        others = [row for row in rows[1:] if mandi(row["name"]) != mandi(rows[0]["name"])]
        first = [tell("price", crop=crop, market=mandi(rows[0]["name"]), price=money(rows[0]["modal"]))]
        first = [" ".join([*first, *_dated(rows[0], language)])]
        near = [tell("near", market=mandi(row["name"]), price=money(row["modal"])) for row in others[:1]]
        return first + near
    if kind == "sell":
        best = data["best"]
        total = tell("sell_total", qty=f"{data['quantity']:g}", total=money(best.get("net", 0) * data["quantity"]))
        first = [
            tell("sell_best", market=mandi(best["name"]), crop=crop, price=money(best["modal"])),
            *_dated(best, language),
        ]
        if data.get("asked") and best.get("net", 0) > 0:
            first.append(total)
        return [" ".join(first), tell(f"advice_{data['advice']}")]
    if kind == "alert":
        return [tell(f"alert_{data['direction']}", crop=crop, price=money(data["price"]))]
    if kind == "task":
        return [tell("task", day=day(language, data["day"]), time=hour(language, data.get("time") or "07:00"))]
    if kind == "money":
        return [tell("spent" if data["kind"] == "expense" else "earned", amount=money(data["amount"]))]
    if kind == "ledger" and data.get("category"):
        return [tell("spent_on", amount=money(data["expense"]))]
    if kind == "ledger":
        if not data["income"] and not data["expense"]:
            return [tell("ledger_empty")]
        key = "ledger" if data["profit"] >= 0 else "ledger_loss"
        return [tell(key, income=money(data["income"]), expense=money(data["expense"]), profit=money(data["profit"]))]
    if kind == "harvest":
        worth = [tell("harvest_worth", amount=money(data["worth"]))] if data.get("worth") else []
        return [tell("harvest", crop=crop), *worth]
    if kind == "crop":
        near = day(language, data["harvest"])
        if data.get("tasks"):
            return [tell("crop_new", crop=crop, acres=f"{data.get('acres') or 1:g}", count=data["tasks"], day=near)]
        return [tell("crop", crop=crop, age=data["age"], day=near)]
    if kind == "guide":
        return [tell("guide", crop=crop, count=data["info"]["days"])]
    if kind == "grow":
        top = data["rows"][0]
        return [tell("grow", crop=crops.label(top["crop"], language), amount=money(top["profit"]))]
    if kind == "dose":
        items = [tell("bags", count=f"{i['bags']:g}", item=i["name"]) for i in data["items"] if i["kg"]]
        return [tell("dose", crop=crop, acres=f"{data['acres']:g}", items=", ".join(items))]
    if kind == "weather":
        wet = next((d for d in data["days"][:4] if d["rain"] >= 2 and (d["chance"] or 0) >= 50), None)
        rain = tell("rain_on", day=day(language, wet["day"])) if wet else tell("no_rain")
        return [tell("weather", temp=round(data["now"]["temp"])), rain]
    if kind == "spray":
        if not data["windows"]:
            return [tell("no_spray")]
        slot = data["windows"][0]
        start, end = hour(language, slot["from"][11:16]), hour(language, slot["to"][11:16])
        return [tell("spray", day=day(language, slot["from"]), **{"from": start, "to": end})]
    if kind == "water":
        return [tell(f"water_{data['level']}")]
    if kind == "symptoms" and not data["rows"][0].get("sure"):
        return [tell("photo")]
    if kind == "symptoms":
        top = data["rows"][0]
        return [tell("symptoms", name=farm_words(language, top["name"]), now=farm_words(language, top["now"][0]))]
    if kind == "schemes":
        return [] if data.get("query") else [tell("schemes", count=len(data["rows"]))]
    if kind == "contact":
        return [tell("contact", name=row["name"], number=" ".join(str(row["number"]))) for row in data["rows"][:1]]
    if kind == "listing":
        return [tell("listing")]
    if kind == "here":
        page = tell(f"page_{data['screen']}")
        first = tell("here", page=f"{page}, {crop}" if crop else page)
        been = [tell("here_from", page=tell(f"page_{data['been'][0].split()[0]}"))] if data.get("been") else []
        can = [tell("here_can", items=", ".join(data["can"][:3]))] if data.get("can") else []
        shown = [tell("here_items", items=", ".join(data["items"][:4]))] if data["items"] and not can else []
        if inside := data.get("inside"):
            box = [tell("here_box", box=inside["box"])] if inside.get("box") else []
            held = [_held(language, *row) for row in inside.get("fields", [])] + inside.get("picked", [])
            chosen = held if box else inside.get("chosen", [])
            return [first, *box, *([tell("here_chosen", items=", ".join(chosen[:4]))] if chosen else [])]
        return [first, *been, *can, *shown]
    if kind == "trust":
        top = data["rows"][0]
        if top["topic"] == "prices":
            return [tell("trust_prices", day=_date(language, top["as_of"]), count=money(top["count"]))]
        return [tell(f"trust_{top['topic']}")]
    if kind == "samples":
        return [tell("samples_gone")] if data.get("removed") else [tell("samples", count=sum(data["totals"].values()))]
    if kind == "listings":
        return [tell("listings", count=len(data["rows"])) if data["rows"] else tell("no_listings")]
    if kind == "loan":
        return [tell("loan", amount=money(data["emi"]), interest=money(data["interest"]))]
    if kind == "kept":
        return [tell("kept")]
    simple = {"diary": "diary", "done": "done", "whatsapp": "whatsapp"}
    return [tell(simple[kind])] if kind in simple else []


UI = {
    "open_camera": "camera",
    "open": "open",
    "back": "back",
    "scroll": "open",
    "language": "language",
    "friend": "friend",
    "profile": "profile",
    "tour": "tour",
    "end": "bye",
    "stay": "unchanged",
    "pace": "pace",
}
PROBLEMS = {
    "ask for a photo": "photo",
    "farm place is not known": "no_place", "weather service": "offline_sky", "no crop is running": "no_crop",
    "nothing to undo": "no_undo", "no crop fits sowing": "no_grow", "what should i remind": "remind_what",
}  # fmt: skip


def answer(results: list, language: str) -> list[str] | None:
    """The whole reply for a set of tool results, or None when the model has to put it into words."""
    saved, told, opened = [], [], []
    for result in results:
        if result.card:
            words = _managed(result.card, language) or lines(result.card, language)
            if not words:
                return None
            (saved if result.card["kind"] in SAVED and result.card["status"] == "done" else told).append(words)
        elif result.ui and result.ui.get("name"):
            opened.append(say(language, "pressed", name=result.ui["name"]))
        elif result.ui and result.ui["type"] in UI:
            speaks = result.ui.get("language", language) if result.ui["type"] == "language" else language
            opened.append(say(speaks, UI[result.ui["type"]]))
        elif result.fact:
            fact = result.fact.casefold()
            key = next((key for part, key in PROBLEMS.items() if part in fact), None)
            if key:
                told.append([say(language, key)])
            elif fact.startswith("no ") and " price" in fact:
                crop = crops.resolve(fact)
                told.append([say(language, "no_price", crop=crops.label(crop, language) if crop else "")])
            else:
                return None
    spoken = (
        [say(language, "many", count=len(saved))] if len(saved) > 2 else [line for words in saved for line in words]
    )
    each = 2 if len(told) < 3 else 1
    spoken += [line for words in told[:4] for line in words[:each]]
    return spoken or opened[-1:]

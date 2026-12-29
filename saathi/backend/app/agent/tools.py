"""What the voice assistant can do. Every tool validates its input, does the work and returns a card."""

import asyncio
import inspect
import re
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal

from pydantic import BeforeValidator, Field, SkipValidation, ValidationError, validate_call

from app.agent import lexicon, parts
from app.agent.lexicon import has
from app.core.clock import now, today
from app.core.ids import new_id
from app.domain import crops, geo
from app.services import doctor, exchange, farm, forms, land, schemes, sources, users, weather
from app.services.container import Container
from app.store import Doc

SCREENS = (
    "home", "market", "land", "crops", "calendar", "diary", "money", "weather", "doctor", "schemes", "forms",
    "exchange", "alerts", "tools", "profile", "chat", "mark", "play", "claim", "bill", "label", "health", "near", "truck",
)  # fmt: skip


def _crop(value: object) -> str:
    found = crops.resolve(str(value or ""))
    if not found:
        raise ValueError("unknown crop")
    return found


def _maybe_crop(value: object) -> str | None:
    return crops.resolve(str(value or "")) if value else None


def _day(value: object) -> date:
    text = str(value or "today").strip().casefold()
    words = {"today": 0, "tomorrow": 1, "yesterday": -1, "day after tomorrow": 2}
    if text in words:
        return today() + timedelta(days=words[text])
    return date.fromisoformat(text[:10])


def _number(value: object) -> object:
    if isinstance(value, str):
        text = value.casefold().replace(",", "").replace("₹", "").strip()
        match = re.match(r"([\d.]+)\s*(lakh|crore|k|hazar|thousand)?", text)
        if match:
            scale = {"lakh": 1e5, "crore": 1e7, "k": 1e3, "hazar": 1e3, "thousand": 1e3}.get(match.group(2) or "", 1)
            return float(match.group(1)) * scale
    return value


Crop = Annotated[str, BeforeValidator(_crop)]
AnyCrop = Annotated[str | None, BeforeValidator(_maybe_crop)]
Day = Annotated[date, BeforeValidator(_day)]
Money = Annotated[float, BeforeValidator(_number), Field(gt=0, le=1e9)]
MaybeNumber = Annotated[float | None, BeforeValidator(_number)]
Clock = Annotated[str | None, Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


UNNAMED = set(
    [
        "work",
        "task",
        "some work",
        "new work",
        "a task",
        "new task",
        "ad work",
        "add work",
        "farm work",
        "reminder",
        "काम",
        "कार्य",
        "नया काम",
        "नवीन काम",
        "কাজ",
        "வேலை",
        "పని",
        "ಕೆಲಸ",
        "പണി",
        "ജോലി",
        "કામ",
        "ਕੰਮ",
        "କାମ",
    ]
)


def falls_on(task: Doc, day: date) -> bool:
    by = (day - date.fromisoformat(task["day"])).days
    every = {"daily": 1, "weekly": 7, "monthly": 30}.get(task.get("repeat") or "")
    return by == 0 or by > 0 and bool(every) and by % every == 0


@dataclass
class Result:
    card: Doc | None = None
    ui: Doc | None = None
    fact: str = ""
    lookup: bool = False


@dataclass
class Context:
    c: Container
    user: Doc
    farm: Doc
    language: str
    screen: str = "home"
    said: str = ""
    crop: str = ""
    seen: str = ""
    page: str = ""
    controls: list[Doc] = field(default_factory=list)
    trail: list[Doc] = field(default_factory=list)
    inside: Doc = field(default_factory=dict)
    step: int = 0
    keep: bool = True
    before: str = ""
    known: set[float] = field(default_factory=set)
    cards: list[Doc] = field(default_factory=list)
    past: list[Doc] = field(default_factory=list)

    @property
    def here(self) -> tuple[float, float] | None:
        return (self.user["lat"], self.user["lon"]) if self.user.get("lat") else None

    @property
    def main_crop(self) -> str | None:
        if self.farm["crops"]:
            return self.farm["crops"][0]["crop"]
        return next(iter(self.user.get("crops") or []), None)

    @property
    def rate(self) -> float:
        return float(self.user.get("transport_rate") or 2.0)

    async def save(self, kind: str, data: Doc, *, undo: list[Doc] | None = None, status: str = "done") -> Doc:
        card = {
            "id": new_id("crd"), "user_id": self.user["id"], "kind": kind, "status": status, "data": data,
            "undo": undo or [], "ts": now().isoformat(timespec="seconds"),
        }  # fmt: skip
        if undo and (doing := DOING.get()):
            card["act"] = doing
        self.cards.append(card)
        return await self.c.store.put("cards", card) if self.keep else card


Handler = Callable[..., Awaitable[Result]]
DOING: ContextVar[Doc | None] = ContextVar("doing", default=None)
TOOLS: dict[str, Handler] = {}
GUIDE: list[str] = []
LOOKUPS: set[str] = set()


def tool(usage: str, *, lookup: bool = False) -> Callable[[Handler], Handler]:
    def register(handler: Handler) -> Handler:
        name = handler.__name__
        handler.__annotations__["ctx"] = SkipValidation[Any]
        checked = validate_call(handler)
        TOOLS[name] = checked
        GUIDE.append(f"{name} {usage}")
        if lookup:
            LOOKUPS.add(name)
        return checked

    return register


EVERY = re.compile(
    r"every|daily|weekly|each|roz|har |रोज|हर |दर|প্রতি|রোজ|தினமும்|ஒவ்வொரு|வாரம்|రోజూ|ప్రతి|ಪ್ರತಿ|ದಿನವೂ|എല്ലാ|ദിവസവും|દરરોજ|રોજ|દર |ਰੋਜ਼|ਹਰ |ପ୍ରତି|ସବୁଦିନ",
    re.I,
)
ALIAS = {
    "update_profile": {"crops": "crops_grown", "acres": "land_acres"},
    "check_label": dict.fromkeys(
        ("pesticide", "product", "active", "ingredient", "active_ingredient", "label"), "name"
    ),
}


def plain(action: Doc) -> Doc:
    """The model sometimes nests the inputs or renames one; bring both back to one flat action."""
    inner = next(
        (action[key] for key in ("inputs", "input", "args", "parameters") if isinstance(action.get(key), dict)), {}
    )
    flat = {**{k: v for k, v in action.items() if not isinstance(v, dict)}, **inner}
    if flat.get("type") == "change_last":
        changes = action.get("changes")
        flat = {**(changes if isinstance(changes, dict) else {}), **flat}
        return {"type": "change_last", "changes": {k: v for k, v in flat.items() if k not in ("type", "changes")}}
    names = ALIAS.get(str(flat.get("type")), {})
    return {names.get(key, key): value for key, value in flat.items()}


async def run(ctx: Context, action: Doc) -> Result:
    name = str(action.get("type") or "")
    handler = TOOLS.get(name)
    if not handler:
        return Result(fact=f"{name}: not available")
    known = inspect.signature(handler).parameters
    values = {key: value for key, value in action.items() if key in known and value not in (None, "")}
    for key, value in values.items():
        if isinstance(value, list) and known[key].annotation is str:
            values[key] = ", ".join(map(str, value))
    if name not in ("undo_last", "change_last"):
        DOING.set({"type": name, **values})
    if values.get("repeat") and not EVERY.search(ctx.said):
        del values["repeat"]
    try:
        return await handler(ctx, **values)
    except ValidationError as error:
        problem = error.errors()[0]
        wrong = str(problem["loc"][0]) if problem["loc"] else ""
        if wrong in values and known[wrong].default is not inspect.Parameter.empty:
            return await run(ctx, {key: value for key, value in action.items() if key != wrong})
        if wrong == "crop" and values.get("crop"):
            return Result(
                fact=f"The app has no information on {values['crop']} yet, only on 40 main crops", lookup=True
            )
        return Result(fact=f"{name} not done: the {wrong or 'request'} was not clear", lookup=True)
    except (LookupError, ValueError) as error:
        return Result(fact=f"{name} not done: {error}", lookup=True)


def rupees(value: float) -> str:
    return f"₹{value:,.0f}"


# ---- market


@tool("{crop, place?, days?: 30|90|180|365} price of a crop today, nearest mandis and chart of past days", lookup=True)
async def show_price(ctx: Context, crop: Crop, place: str = "", days: int = 120) -> Result:
    market = ctx.c.market
    state = next(
        (m["state"] for m in market.markets.values() if place and geo.plain(m["state"]) == geo.plain(place)), ""
    )
    if place and not state:
        rows = market.quotes(crop, near=ctx.here, place=place, limit=6)
        spot = geo.town(place)
        if not rows and spot:
            rows = market.quotes(crop, near=(spot[1], spot[2]), limit=6)
    else:
        rows = market.quotes(
            crop,
            near=None if state else ctx.here,
            state=state or ("" if ctx.here else ctx.user.get("state") or ""),
            limit=6,
        )
    if not rows:
        return Result(fact=f"No {crop} price found in the last {10} days near {place or 'the farmer'}")
    top = rows[0]
    line = market.history(crop, market=top["market_id"]) or market.history(crop, state=top["state"])
    own = len(line) >= 20
    if not own:
        line = market.history(crop, state=top["state"])
    card = await ctx.save(
        "price",
        {"crop": crop, "rows": rows, "history": line[-max(14, min(days, 400)) :], "line": top["name"] if own else top["state"],
         "msp": crops.msp(crop), "source": _source(ctx, top["day"])},
    )  # fmt: skip
    listed = "; ".join(
        f"{r['name']} {rupees(r['modal'])}/quintal on {r['day']}" + (f", {r['km']} km" if "km" in r else "")
        for r in rows[:3]
    )
    return Result(card, fact=f"{crop} price: {listed}. Week change {top['week']}%.{_moved(crop, line)}", lookup=True)


def _moved(crop: str, line: list[Doc]) -> str:
    """How the price travelled, for "how did it change" and "why"."""
    if len(line) < 14:
        return ""
    recent = line[-90:]
    high, low = max(recent, key=lambda row: row["modal"]), min(recent, key=lambda row: row["modal"])
    cut = sorted({month for season in crops.BY_ID[crop]["seasons"] for month in season.get("harvest") or []})
    return (
        f" Since {recent[0]['day']}: began {rupees(recent[0]['modal'])}, highest {rupees(high['modal'])} on {high['day']}, "
        f"lowest {rupees(low['modal'])} on {low['day']}, now {rupees(recent[-1]['modal'])}."
        + (
            f" Usual harvest time, when more of it reaches the mandi: {', '.join(date(2026, m, 1).strftime('%B') for m in cut)}."
            if cut
            else ""
        )
    )


def _source(ctx: Context, day: str) -> Doc:
    return {"name": "AGMARKNET, data.gov.in", "url": "https://agmarknet.gov.in/", "as_of": day}


@tool("{crop, quantity?} where to sell for most money after transport, and sell now or wait", lookup=True)
async def sell_advice(ctx: Context, crop: Crop, quantity: MaybeNumber = None) -> Result:
    found = ctx.c.market.outlook(crop, ctx.here, ctx.user.get("state") or "", ctx.rate)
    if not found:
        return Result(fact=f"No recent {crop} prices")
    if not quantity:
        # "All the onion I have" is what is noted as stored at home.
        stock = (
            row["value"].get("qty")
            for row in ctx.farm.get("kept") or []
            if (row["kind"], row["key"]) == ("mk_stock", crop)
        )
        quantity = next(stock, None)
    card = await ctx.save(
        "sell", {**found, "quantity": quantity or 10, "asked": bool(quantity), "source": _source(ctx, found["as_of"])}
    )
    best, near = found["best"], found["nearest"]
    fact = (
        f"{crop}: best after transport {best['name']} {rupees(best['modal'])}/quintal"
        + (f", {best['km']} km, {rupees(best['net'])} left" if "net" in best else "")
        + f"; nearest {near['name']} {rupees(near['modal'])}. Past-price reading: {found['advice']}"
        + (f", month change {found['month_change']}%" if found["month_change"] is not None else "")
        + (
            f". {quantity:g} quintal would bring about {rupees(best.get('net', best['modal']) * quantity)} after transport"
            if quantity
            else ""
        )
        + ". This is from past prices, not a promise."
    )
    return Result(card, fact=fact, lookup=True)


@tool('{crop, direction: "above"|"below", price} tell the farmer when a price is reached')
async def price_alert(ctx: Context, crop: Crop, price: Money, direction: Literal["above", "below"] = "above") -> Result:
    alert = await ctx.c.store.put(
        "alerts",
        {"id": new_id("alt"), "user_id": ctx.user["id"], "status": "active", "crop": crop, "direction": direction,
         "price": round(price)},
    )  # fmt: skip
    quote = next(iter(ctx.c.market.quotes(crop, near=ctx.here, limit=1)), None)
    card = await ctx.save("alert", {**alert, "now": quote}, undo=[_drop("alerts", alert)])
    return Result(card, fact=f"Alert set: {crop} {direction} {rupees(price)}")


def _drop(collection: str, doc: Doc) -> Doc:
    return {"collection": collection, "id": doc["id"]}


# ---- farm work


def upcoming(day: date, time: str | None, at: datetime, repeat: str = "") -> tuple[date, str]:
    """A reminder never lands in the past: a passed hour moves to tomorrow, an unnamed one to the next hour."""
    if day != at.date() or (time or "07:00") > f"{at:%H:%M}":
        return day, time or "07:00"
    if time or repeat or at.hour >= 21:
        return day + timedelta(days={"weekly": 7, "monthly": 30}.get(repeat, 1)), time or "07:00"
    return day, f"{at.hour + 1:02d}:00"


@tool('{title, day: YYYY-MM-DD, time?: "HH:MM", repeat?: "daily"|"weekly"|"monthly", crop?} reminder or calendar work')
async def add_task(
    ctx: Context, title: Annotated[str, Field(min_length=2, max_length=160)], day: Day = None, time: Clock = None,
    repeat: Literal["", "daily", "weekly", "monthly"] = "", crop: AnyCrop = None,
) -> Result:  # fmt: skip
    if ctx.said and title.strip(" .।").casefold() in UNNAMED:
        if ctx.screen in ("voice", "chat") and (lexicon.has("reminder", ctx.said) or lexicon.has("remind", ctx.said)):
            return Result(fact="What should I remind you about?")
        # Nothing was named, so the box opens instead of a task called "Work" being saved.
        return await open_screen(ctx, "calendar", part="add", day=day or today())
    day, time = upcoming(day or today(), time, now(), repeat)
    task = await farm.add_task(ctx.c.store, ctx.user, title, day, time, repeat=repeat, crop=crop)
    card = await ctx.save("task", task, undo=[_drop("tasks", task)])
    return Result(card, fact=f"Reminder saved: {title} on {task['day']} {task['time']}")


@tool("{title} mark a task as done")
async def finish_task(ctx: Context, title: str) -> Result:
    words = set(geo.plain(title).split()) or {title.casefold()}
    scored = [
        (len(words & set(geo.plain(t["title"]).split())) + (title.casefold() in t["title"].casefold()), t)
        for t in ctx.farm["tasks"]
    ]
    points, task = max(scored, key=lambda pair: pair[0], default=(0, None))
    if not points or not task:
        raise LookupError("no matching task")
    entry = await farm.finish_task(ctx.c.store, ctx.user, task)
    card = await ctx.save(
        "done", {**task}, undo=[{"collection": "tasks", "id": task["id"], "before": task}, _drop("entries", entry)]
    )
    return Result(card, fact=f"Marked done: {task['title']}")


@tool(
    '{kind: "expense"|"income", amount, category: "seed"|"fertiliser"|"pesticide"|"labour"|"diesel"|"machine"|"water"|"transport"|"sale"|"other", crop?, note?, day?}'
)
async def add_money(
    ctx: Context, kind: Literal["expense", "income"], amount: Money, category: str = "other", crop: AnyCrop = None,
    note: str = "", day: Day = None,
) -> Result:  # fmt: skip
    entry = await farm.add_entry(
        ctx.c.store, ctx.user, kind, amount=round(amount, 2), category=category, crop=crop, text=note, day=day
    )
    ctx.farm["entries"].insert(0, entry)
    totals = farm.ledger(ctx.farm["entries"])
    card = await ctx.save("money", {**entry, "totals": totals}, undo=[_drop("entries", entry)])
    return Result(card, fact=f"Saved {kind} {rupees(amount)} {category}")


@tool('{text, crop?, day?, kind?: "work"|"note"} write in the farm diary: what was done or seen')
async def add_diary(
    ctx: Context, text: Annotated[str, Field(min_length=2)], crop: AnyCrop = None, day: Day = None,
    kind: Literal["work", "note"] = "work",
) -> Result:  # fmt: skip
    entry = await farm.add_entry(ctx.c.store, ctx.user, kind, crop=crop, text=text, day=day)
    ctx.farm["entries"].insert(0, entry)
    return Result(await ctx.save("diary", entry, undo=[_drop("entries", entry)]), fact="Written in the diary")


@tool('{crop, quantity, unit: "quintal"|"kg"|"bag"|"crate", day?} harvest record')
async def add_harvest(ctx: Context, crop: Crop, quantity: Money, unit: str = "quintal", day: Day = None) -> Result:
    entry = await farm.add_entry(ctx.c.store, ctx.user, "harvest", crop=crop, qty=quantity, unit=unit, day=day)
    ctx.farm["entries"].insert(0, entry)
    quote = next(iter(ctx.c.market.quotes(crop, near=ctx.here, limit=1)), None)
    worth = (
        round(quantity * quote["modal"] / (100 if unit == "kg" else 1)) if quote and unit in ("kg", "quintal") else None
    )
    card = await ctx.save("harvest", {**entry, "worth": worth, "quote": quote}, undo=[_drop("entries", entry)])
    return Result(
        card,
        fact=f"Harvest saved {quantity:g} {unit} {crop}"
        + (f", worth about {rupees(worth)} at {quote['name']}" if worth else ""),
    )


@tool(
    "{crop?, category?, days?} income, expense and profit; category only when named",
    lookup=True,
)
async def show_money(ctx: Context, crop: AnyCrop = None, days: int = 365, category: str | None = None) -> Result:
    category = category if category in lexicon.pick(1, ctx.said) else None
    totals = farm.ledger(ctx.farm["entries"], days=days, crop=crop, category=category)
    card = await ctx.save("ledger", {**totals, "crop": crop, "days": days, "category": category})
    top = totals["categories"][0] if totals["categories"] else None
    return Result(
        card,
        fact=f"Spent on {category} alone: {rupees(totals['expense'])}"
        if category
        else f"Income {rupees(totals['income'])}, expense {rupees(totals['expense'])}, profit {rupees(totals['profit'])}"
        + (
            "; spent on " + ", ".join(f"{row['name']} {rupees(row['amount'])}" for row in totals["categories"][:6])
            if top
            else "; no expense noted"
        )
        + earned_by_crop(ctx.farm["entries"] if not crop else []),
        lookup=True,
    )


def earned_by_crop(entries: list[Doc]) -> str:
    earned: dict[str, float] = {}
    for row in entries:
        if row.get("kind") == "income" and row.get("amount") and row.get("crop"):
            earned[row["crop"]] = earned.get(row["crop"], 0) + row["amount"]
    ranked = sorted(earned.items(), key=lambda pair: -pair[1])[:5]
    return "; income by crop: " + ", ".join(f"{crop} {rupees(amount)}" for crop, amount in ranked) if ranked else ""


@tool("{crop, sown: YYYY-MM-DD, acres?} start a crop: makes the full work calendar")
async def start_crop(ctx: Context, crop: Crop, sown: Day = None, acres: MaybeNumber = None) -> Result:
    place = ctx.farm["fields"][0] if ctx.farm["fields"] else None
    doc, tasks = await farm.start_crop(ctx.c.store, ctx.user, crop, sown or today(), acres, place and place["id"])
    ctx.farm["crops"].insert(0, doc)
    grown = list(dict.fromkeys([crop, *(ctx.user.get("crops") or [])]))
    await users.update(ctx.c.store, ctx.user, {"crops": grown})
    card = await ctx.save(
        "crop", {**doc, "tasks": len(tasks)}, undo=[_drop("crops", doc), *(_drop("tasks", t) for t in tasks)]
    )
    return Result(card, fact=f"{crop} started, {len(tasks)} works added to calendar, harvest near {doc['harvest']}")


@tool("{crop?} stage of a growing crop and what to do now", lookup=True)
async def show_crop(ctx: Context, crop: AnyCrop = None) -> Result:
    grown = [c for c in ctx.farm["crops"] if not crop or c["crop"] == crop]

    def told(doc: Doc) -> str:
        stage = doc["stages"][doc["stage"]]
        return f"{doc['crop']} day {doc['age']} of {doc['days']}, stage {stage['name']}. Work now: {', '.join(stage['work'])}. Harvest near {doc['harvest']}"

    if len(grown) > 1 and not crop:
        listed = await TOOLS["show_list"](ctx, "crops")
        return Result(listed.card, fact=f"{len(grown)} crops growing: " + "; ".join(map(told, grown[:4])), lookup=True)
    if grown:
        return Result(await ctx.save("crop", grown[0]), fact=told(grown[0]), lookup=True)
    if not crop:
        raise LookupError("no crop is running; ask which crop and sowing date")
    info = crops.BY_ID[crop]
    fact = f"{crop}: {info['days']} days, seed {info['seed_kg_acre']} kg/acre, NPK {info['npk_kg_acre']} kg/acre, yield {info['yield_q_acre']} quintal/acre, soil {info['soil']}, sowing months {[s['sow'] for s in info['seasons']]}. Work by stage: {crops.care(crop)}"
    return Result(await ctx.save("guide", {"crop": crop, "info": info}), fact=fact, lookup=True)


@tool("{} what to grow this season, ranked by likely profit", lookup=True)
async def what_to_grow(ctx: Context) -> Result:
    prices = {row["crop"]: row["price"] for row in await board(ctx)}
    ground = ctx.farm["fields"][0].get("soil") if ctx.farm["fields"] else None
    acres = float(ctx.user.get("land_acres") or 1)
    rows = farm.what_to_grow(prices, acres, ground)
    if not rows:
        return Result(fact="No crop fits sowing this month")
    card = await ctx.save(
        "grow", {"rows": rows, "acres": acres, "source": _source(ctx, ctx.c.market.freshness()["as_of"])}
    )
    return Result(
        card,
        fact="Can sow now: "
        + "; ".join(f"{r['crop']} about {rupees(r['profit'])} profit on {acres:g} acre" for r in rows[:3])
        + ". Estimate at today's price.",
        lookup=True,
    )


async def board(ctx: Context) -> list[Doc]:
    return await asyncio.to_thread(
        ctx.c.market.board, ctx.here, ctx.user.get("state") or "", ctx.user.get("crops") or []
    )


@tool("{crop, acres?} DAP, urea and MOP bags needed", lookup=True)
async def fertiliser_dose(ctx: Context, crop: Crop, acres: MaybeNumber = None) -> Result:
    dose = farm.fertiliser(crop, acres or float(ctx.user.get("land_acres") or 1))
    listed = ", ".join(f"{item['name']} {item['bags']:g} bags" for item in dose["items"] if item["kg"])
    return Result(
        await ctx.save("dose", dose),
        fact=f"{crop} on {dose['acres']:g} acre: {listed} for the whole season, split in doses. Soil test first. When, by stage: {crops.care(crop)}.",
        lookup=True,
    )


# ---- weather


async def _sky(ctx: Context) -> Doc:
    if not ctx.here:
        raise LookupError("farm place is not known; ask village or district")
    data = await weather.forecast(*ctx.here)
    if not data:
        raise LookupError("weather service did not answer")
    return data


@tool("{} weather for the farm for 7 days", lookup=True)
async def show_weather(ctx: Context) -> Result:
    data = await _sky(ctx)
    return Result(
        await ctx.save("weather", {k: v for k, v in data.items() if k != "past"} | {"hours": data["hours"][:24]}),
        fact=sky_line(data),
        lookup=True,
    )


def sky_line(data: Doc) -> str:
    current = data["now"]
    ahead = "; ".join(
        f"{d['day']} {d['min']:.0f}-{d['max']:.0f}C {d['sky']} rain {d['rain']:.0f}mm ({d['chance']}%)"
        for d in data["days"][:7]
    )
    gone = (data.get("past") or [None])[-1]
    before = f" {gone['day']} had {gone['rain']:.0f}mm rain." if gone else ""
    return f"Now {current['temp']:.0f}C {current['sky']}, wind {current['wind']:.0f} km/h, humidity {current['humidity']}%.{before} {ahead}"


@tool("{} best hours to spray", lookup=True)
async def spray_time(ctx: Context) -> Result:
    data = await _sky(ctx)
    windows = data["spray"]
    card = await ctx.save(
        "spray", {"windows": windows, "hours": data["hours"][:36], "source": data["source"], "as_of": data["as_of"]}
    )
    listed = "; ".join(f"{w['from'][:16].replace('T', ' ')} to {w['to'][11:16]}" for w in windows[:3])
    return Result(
        card, fact=f"Good spray hours: {listed}" if windows else "No safe spray hours in the next two days", lookup=True
    )


@tool("{crop?} does the field need water today", lookup=True)
async def water_need(ctx: Context, crop: AnyCrop = None) -> Result:
    if crop and all(c["crop"] != crop for c in ctx.farm["crops"]):
        info = crops.BY_ID[crop]
        fact = f"{crop} is not growing here; it needs about {info['water_mm']} mm of water over its {info['days']} days"
        return Result(await ctx.save("guide", {"crop": crop, "info": info}), fact=fact, lookup=True)
    data = await _sky(ctx)
    grown = next((c for c in ctx.farm["crops"] if not crop or c["crop"] == crop), None)
    acres = float((grown or {}).get("acres") or ctx.user.get("land_acres") or 1)
    need = weather.irrigation(data, grown["kc"] if grown else 0.9, acres)
    card = await ctx.save(
        "water",
        {
            **need,
            "crop": grown and grown["crop"],
            "acres": acres,
            "moisture": data["soil_moisture"],
            "days": data["days"][:4],
            "source": data["source"],
        },
    )
    words = {"skip": "no watering needed now", "soon": "water in 1-2 days", "now": "water now"}[need["level"]]
    return Result(
        card,
        fact=f"{words}; need {need['need_mm']} mm, about {need['litres']:,} litres for {acres:g} acre, rain coming {need['next_rain_mm']} mm",
        lookup=True,
    )


# ---- crop health


@tool(
    "{problem: the signs as told, in English, never a disease name, crop?} disease or pest signs told by voice",
    lookup=True,
)
async def check_symptoms(ctx: Context, problem: str, crop: AnyCrop = None) -> Result:
    crop = crop or next(iter(crops.mentioned(ctx.said)), None) or ctx.main_crop
    rows = (
        doctor.search(f"{problem} {ctx.said}", crop)
        or [doctor.cited(d, crop) for d in doctor.DISEASES if crop in d["crops"]][:3]
    )
    if not rows:
        raise LookupError("ask for a photo of the plant")
    card = await ctx.save("symptoms", {"crop": crop, "problem": problem, "rows": rows[:3]})
    if not rows[0].get("sure"):
        return Result(
            card, fact="These signs do not match one disease. Ask for a clear photo of the plant", lookup=True
        )
    fact = (
        "Possible: "
        + "; ".join(f"{d['name']} ({d['symptoms'][0]}); now: {d['now'][0]}" for d in rows[:2])
        + ". A photo gives a surer answer."
    )
    return Result(card, fact=fact, lookup=True)


@tool("{crop?} open the camera to photograph a sick plant")
async def open_camera(ctx: Context, crop: AnyCrop = None) -> Result:
    if ctx.page in ("label", "bill"):
        return Result(
            ui={"type": "scan"},
            fact=f"The {'packet' if ctx.page == 'label' else 'bill'} scanner is open. Hold the printed side in the frame; it takes the photo by itself",
        )
    if ctx.screen not in ("voice", "chat"):
        return Result(
            ui={"type": "open_camera"},
            fact="The crop doctor's camera is open. Hold one sick leaf close to it in daylight",
        )
    return Result(
        await ctx.save("camera", {"crop": crop}),
        fact="The camera is open and no photo is taken yet. The farmer should hold one sick leaf close to it in daylight; it takes the photo by itself in five seconds",
    )


# ---- schemes, forms, help


@tool('{query} government schemes for a need: "tractor", "crop insurance", "loan"', lookup=True)
async def find_scheme(ctx: Context, query: str = "") -> Result:
    rows = schemes.listing(ctx.user, query=query)[:4]
    rows = rows or schemes.listing(ctx.user)[:4]
    card = await ctx.save("schemes", {"query": query, "rows": rows})
    one = next((r for r in schemes.SCHEMES if r["id"] == query), None)
    if one:
        details = {key: "; ".join(one[key]) for key in ("eligibility", "documents", "steps") if one.get(key)}
        fact = f"{one['name']}: {one['benefit']} " + " ".join(f"{key}: {text}." for key, text in details.items())
        return Result(card, fact=fact + (f" Help line {one['helpline']}" if one.get("helpline") else ""), lookup=True)
    fact = "; ".join(
        f"{r['name']}: {r['benefit']}" + (f" (help {r['helpline']})" if r.get("helpline") else "") for r in rows[:2]
    )
    return Result(card, fact=fact, lookup=True)


@tool(
    '{form: "pm_kisan"|"crop_loss"|"kcc"|"soil_test"|"machinery"|"solar_pump"|"letter"|"sale_note", values?: {field: value}} fill a form or add answers'
)
async def fill_form(ctx: Context, form: str, values: dict[str, Any] | None = None) -> Result:
    if form not in forms.FORMS:
        raise LookupError("no such form")
    doc_id = f"frm_{ctx.user['id']}_{form}"
    before = await ctx.c.store.get("forms", doc_id)
    base = before["values"] if before else forms.prefill(form, ctx.user, ctx.farm)
    filled = forms.fill(form, base, values or {})
    changed = [key for key in filled if filled[key] != base.get(key)]
    await ctx.c.store.put(
        "forms", {"id": doc_id, "user_id": ctx.user["id"], "form": form, "values": filled, "status": "draft"}
    )
    view = forms.view(form, filled)
    undo = (
        [{"collection": "forms", "id": doc_id, "before": before}] if before else [{"collection": "forms", "id": doc_id}]
    )
    labels = {f["key"]: f["label"] for f in view["fields"]}
    missing = [f"{labels[key]} (field {key})" for key in view["missing"][:3]]
    return Result(
        await ctx.save("form", view, undo=undo),
        fact=(
            f"Written now: {', '.join(f'{labels.get(key, key)} {filled[key]}' for key in changed[:4])}. "
            if changed
            else f"{view['title']} is open with what is known; nothing new was written. "
        )
        + (f"Still needed: {', '.join(missing)}" if missing else "Complete, ready to print"),
    )


@tool("{topic} phone number of a help line", lookup=True)
async def helpline(ctx: Context, topic: str = "") -> Result:
    words = geo.plain(topic).split()
    scored = [
        (sum(w in geo.plain(f"{c['name']} {c['for']}") for w in words if len(w) > 2), c) for c in schemes.CONTACTS
    ]
    found = [c for points, c in sorted(scored, key=lambda pair: -pair[0]) if points]
    ranked = found or schemes.CONTACTS
    if not ranked:
        raise LookupError("no number found")
    card = await ctx.save("contact", {"rows": ranked[:3]})
    return Result(
        card,
        fact="Numbers to call, nobody has been called yet: "
        + "; ".join(f"{c['name']} {' '.join(str(c['number']))}" for c in ranked[:2]),
        lookup=True,
    )


# ---- farmer exchange


@tool(
    '{kind: "sell"|"buy"|"rent"|"labour"|"transport"|"barter", item, quantity?, unit?, price?, per?, want?: item wanted in barter, note?} post a listing for other farmers; item, unit and want in plain English. A load going to the mandi with others is share_truck'
)
async def post_listing(
    ctx: Context, kind: Literal["sell", "buy", "rent", "labour", "transport", "barter"],
    item: Annotated[str, Field(min_length=2, max_length=80)], quantity: MaybeNumber = None, unit: str = "",
    price: MaybeNumber = None, per: str = "", want: str = "", note: str = "",
) -> Result:  # fmt: skip
    draft = {
        "kind": kind,
        "item": item,
        "qty": quantity,
        "unit": unit,
        "price": price,
        "per": exchange.unit_of({"per": per, "unit": unit}),
        "want": want,
        "note": note[:200],
    }
    crop = crops.resolve(item)
    if crop and kind in ("sell", "buy"):
        draft["fair"] = exchange.fairness(ctx.c.market, {**draft, "crop": crop}, ctx.here) if price else None
        draft["quote"] = next(iter(ctx.c.market.quotes(crop, near=ctx.here, limit=1)), None)
        draft["crop"] = crop
    keys = ("kind", "item", "qty", "unit", "price", "per", "want", "note")
    listing = await exchange.post(ctx.c.store, ctx.user, **{key: draft[key] for key in keys})
    card = await ctx.save("listing", draft, undo=[_drop("listings", listing)])
    return Result(card, fact="Posted. Other farmers can see it now")


@tool("{query?, kind?} find listings from other farmers", lookup=True)
async def find_listing(
    ctx: Context, query: str = "", kind: Literal["", "sell", "buy", "rent", "labour", "transport", "barter"] = ""
) -> Result:
    rows = await exchange.browse(ctx.c.store, ctx.c.market, ctx.user, kind=kind, query=query)
    rows = [row for row in rows if not row["mine"]][:5]
    card = await ctx.save("listings", {"query": query, "rows": rows})
    fact = "; ".join(
        f"{r['farmer']}: {r['item']}"
        + (f" {rupees(r['price'])}/{r.get('per')}" if r.get("price") else "")
        + (" (sample listing)" if r.get("sample") else "")
        for r in rows[:3]
    )
    return Result(
        card, fact=f"{len(rows)} farmers are offering this: {fact}" if fact else "Nothing listed yet", lookup=True
    )


# ---- money tools


@tool("{amount, rate, months} loan instalment", lookup=True)
async def loan_cost(
    ctx: Context, amount: Money, rate: Annotated[float, BeforeValidator(_number)] = 7.0, months: int = 12
) -> Result:
    data = farm.loan(amount, rate, max(1, min(months, 360)))
    return Result(
        await ctx.save("loan", data),
        fact=f"Monthly {rupees(data['emi'])}, total interest {rupees(data['interest'])}",
        lookup=True,
    )


# ---- app


IN_VOICE: dict[str, tuple[str, Doc]] = {
    "alerts": ("show_list", {"what": "alerts"}), "diary": ("show_list", {"what": "diary"}),
    "calendar": ("show_list", {"what": "tasks"}), "money": ("show_money", {}), "weather": ("show_weather", {}),
    "crops": ("show_crop", {}), "land": ("show_land", {}), "schemes": ("find_scheme", {}),
    "exchange": ("find_listing", {}), "market": ("show_price", {}), "doctor": ("open_camera", {}),
    "profile": ("show_profile", {}), "claim": ("show_losses", {}), "health": ("field_health", {}),
    "near": ("disease_near", {}), "truck": ("show_trucks", {}),
}  # fmt: skip


@tool(
    "{screen: "
    + "|".join(f'"{s}"' for s in SCREENS)
    + ", part?: a tab or calculator inside the page ("
    + "; ".join(f"{page}: {' '.join(part)}" for page, part in parts.LABELS.items())
    + "), day?: YYYY-MM-DD, calendar only, crop?, more?: bool} open a page, only when the farmer says open or go to; to show something there is always another tool; more true when something must then be pressed or filled there"
)
async def open_screen(
    ctx: Context, screen: str, crop: AnyCrop = None, part: str = "", more: bool = False, day: Day | None = None
) -> Result:
    if screen == "calendar" and day:
        work = [task["title"] for task in ctx.farm["tasks"] if falls_on(task, day)]
        told = f"Already planned for that day: {', '.join(work[:5])}" if work else "Nothing is planned for that day"
        return Result(
            ui={
                "type": "open",
                "screen": screen,
                "view": f"{'add:' if part == 'add' else ''}{day.isoformat()}",
                "more": more,
            },
            fact=f"The box to add work on {day.isoformat()} is open; nothing is added yet. Which work should be added?"
            if part == "add"
            else f"The calendar is open on {day.isoformat()}. {told}",
        )
    known = parts.LABELS.get(screen, {})
    plan = next((row for row in schemes.SCHEMES if screen == "schemes" and row["id"] == part), None)
    if plan:
        return Result(
            ui={"type": "open", "screen": screen, "view": part, "more": more},
            fact=f"{plan['name']} is open on the schemes page. It gives: {plan['amount'] or plan['benefit']}",
        )
    if screen not in SCREENS or part not in known:
        found = parts.find(ctx.said, ctx.page) if screen not in SCREENS or parts.asked(ctx.said) else None
        screen, part = found or (screen, "")
    if screen not in SCREENS:
        raise LookupError("no such page")
    if ctx.screen in ("voice", "chat") and screen in IN_VOICE and not more and not part and not has("page", ctx.said):
        name, values = IN_VOICE[screen]
        return await run(
            ctx, {"type": name, **values, "crop": crop or (ctx.main_crop if name == "show_price" else None)}
        )
    if screen == ctx.page == ctx.screen and not part and not crop and ctx.said:
        return Result(fact=f"The {screen} page was already open and nothing changed on it")
    return Result(
        ui={"type": "open", "screen": screen, "crop": crop, "view": part, "more": more},
        fact=f"The {part.replace('_', ' ')} part of the {screen} page is open now"
        if part
        else f"The {screen} page is open now",
    )


@tool('{language: "hi-IN"|"en-IN"|"mr-IN"|"bn-IN"|"ta-IN"|"te-IN"|"kn-IN"|"ml-IN"|"gu-IN"|"pa-IN"|"od-IN"}')
async def set_language(ctx: Context, language: str) -> Result:
    from app.voice.languages import LANGUAGES

    if language not in LANGUAGES:
        raise LookupError("language not supported")
    await users.update(ctx.c.store, ctx.user, {"language": language})
    return Result(ui={"type": "language", "language": language}, fact="Language changed")


FRIENDS = {"mitra": "green sprout", "bholu": "soft plush cub"}


def look_of(user: Doc) -> str:
    return user["friend"] if user.get("friend") in FRIENDS else "mitra"


@tool(
    '{scarf?: bool, friend?: "mitra" (green sprout)|"bholu" (soft plush cub)|"all"} change or list how you look; no name: leave friend out; scarf puts the red cloth on or off'
)
async def set_friend(ctx: Context, friend: str = "", scarf: bool | None = None) -> Result:
    if ctx.user.get("friend") not in FRIENDS:
        if scarf is not None and not friend:
            await users.update(ctx.c.store, ctx.user, {"scarf": scarf})
            return Result(ui={"type": "scarf", "scarf": scarf}, fact=f"My red scarf is {'on' if scarf else 'off'} now")
        raise LookupError("I have only this one look")
    if friend.casefold() == "all":
        return Result(
            ui={"type": "open", "screen": "profile", "view": "friend"},
            fact=f"All my looks are on the screen, tap one or say its name: {', '.join(FRIENDS.values())}",
        )
    if friend.casefold() == "play":
        return Result(ui={"type": "open", "screen": "play"}, fact="My 3D playground is open")
    names = list(FRIENDS)
    now = look_of(ctx.user)
    chosen = friend.casefold() or (now if scarf is not None else names[(names.index(now) + 1) % len(names)])
    if chosen not in FRIENDS:
        raise LookupError(f"no such character; there are {', '.join(names)}")
    await users.update(ctx.c.store, ctx.user, {"friend": chosen, "scarf": scarf})
    ui = {"type": "friend", "friend": chosen} | ({} if scarf is None else {"scarf": scarf})
    dress = "" if scarf is None else " with a red scarf" if scarf else " without a scarf"
    return Result(ui=ui, fact=f"I, the assistant, look like a {FRIENDS[chosen]}{dress} now")


@tool(
    "{name?, village?, district?, state?, land_acres?, crops?: [..], irrigation?, age?, gender?, owner?: bool, livestock?, equipment?} save facts about the farmer"
)
async def update_profile(
    ctx: Context, name: str = "", village: str = "", district: str = "", state: str = "", land_acres: MaybeNumber = None,
    crops_grown: Annotated[list[str] | str | None, Field()] = None, irrigation: str = "", age: int | None = None, gender: str = "",
    owner: bool | None = None, livestock: str = "", equipment: str = "",
) -> Result:  # fmt: skip
    changes: Doc = {
        "name": name[:60], "village": village[:60], "district": district[:60], "state": state[:40],
        "land_acres": land_acres, "irrigation": irrigation[:60], "age": age, "gender": gender[:10], "owner": owner,
        "livestock": livestock[:120], "equipment": equipment[:120],
    }  # fmt: skip
    if crops_grown:
        found = [crop for crop in map(crops.resolve, crops_grown) if crop]
        changes["crops"] = list(dict.fromkeys([*found, *(ctx.user.get("crops") or [])]))[:12]
    if (village or district) and not ctx.user.get("lat"):
        spot = await land.find(", ".join(filter(None, (village, district)))) or await land.find(district or village)
        if spot:
            where = await land.place(spot["lat"], spot["lon"])
            changes |= {"lat": spot["lat"], "lon": spot["lon"]}
            changes |= {key: where[key] for key in ("district", "state") if where.get(key)}
    changes = {key: value for key, value in changes.items() if value not in (None, "", [])}
    if not changes:
        raise LookupError("no detail was named")
    before = {**ctx.user}
    await users.update(ctx.c.store, ctx.user, changes)
    back = [{"collection": "users", "id": ctx.user["id"], "before": before}]
    return Result(
        await ctx.save("profile", _about(ctx.user, list(changes)), undo=back),
        ui={"type": "profile", "profile": users.public(ctx.user)},
        fact=f"Saved in the profile: {changes}",
    )


ABOUT = (
    "name",
    "village",
    "district",
    "state",
    "land_acres",
    "crops",
    "irrigation",
    "livestock",
    "equipment",
    "age",
    "gender",
)


def _about(user: Doc, fresh: list[str]) -> Doc:
    known = {key: user[key] for key in ABOUT if user.get(key)}
    return {"known": known, "missing": [key for key in ABOUT if key not in known][:6], "fresh": fresh}


@tool("{} the farmer's own details", lookup=True)
async def show_profile(ctx: Context) -> Result:
    data = _about(ctx.user, [])
    return Result(
        await ctx.save("profile", data), fact=f"Profile: {data['known']}; still empty: {data['missing']}", lookup=True
    )


@tool('{what: "age"|"name"|"village"|"land"|"date"|"time"} one plain fact about the farmer or today', lookup=True)
async def tell(ctx: Context, what: Literal["age", "name", "village", "land", "date", "time"]) -> Result:
    user, moment = ctx.user, now()
    place = ", ".join(str(user[key]) for key in ("village", "district", "state") if user.get(key))
    facts = {
        "age": user.get("age") and f"You are {user['age']} years old",
        "name": user.get("name") and f"Your name is {user['name']}",
        "village": place and f"You live in {place}",
        "land": user.get("land_acres") and f"You have {user['land_acres']:g} acres of land",
        "date": f"Today is {moment:%A} {moment.day} {moment:%B %Y}",
        "time": f"It is {moment:%-I:%M %p} now",
    }
    return Result(
        fact=facts[what] or f"You have not told me your {what} yet; tell me and I will remember it", lookup=True
    )


@tool("{text, phone?} open WhatsApp with this message ready; the farmer presses send")
async def whatsapp(ctx: Context, text: Annotated[str, Field(min_length=1, max_length=1500)], phone: str = "") -> Result:
    digits = re.sub(r"\D", "", phone)
    digits = f"91{digits}" if len(digits) == 10 else digits
    card = await ctx.save("whatsapp", {"text": text, "phone": digits if len(digits) >= 11 else ""})
    return Result(card, fact="Message is ready in WhatsApp; the farmer must press send")


@tool(
    '{topic?: "prices"|"weather"|"land"|"schemes"|"advice"|"market"} ONLY when asked if data is true or where it comes from',
    lookup=True,
)
async def show_trust(ctx: Context, topic: str = "") -> Result:
    names = list(sources.TOPICS)
    topic = topic if topic in names else sources.PAGES.get(ctx.screen, "prices")
    rows = [sources.describe(ctx.c.market, name) for name in (topic, *(n for n in names if n != topic))]
    return Result(await ctx.save("trust", {"topic": topic, "rows": rows}))


SAMPLE_COSTS = [
    ("seed", 3200),
    ("fertiliser", 2450),
    ("labour", 1800),
    ("diesel", 950),
    ("pesticide", 1200),
    ("water", 600),
]
SAMPLE_WORK = [
    "Weed the field",
    "Irrigate the field",
    "Check leaves for pests",
    "Service the tractor",
    "Buy fertiliser",
    "Clean the store",
]


@tool(
    '{what?: "all"|"crops"|"money"|"diary"|"tasks"|"alerts"|"market", count?} add dummy, demo or test entries when asked'
)
async def add_samples(ctx: Context, what: str = "all", count: int = 3) -> Result:
    store, user, count = ctx.c.store, ctx.user, max(1, min(count, 12))
    names = [*dict.fromkeys([*(user.get("crops") or []), "wheat", "onion", "tomato", "gram"])]
    made: list[tuple[str, Doc]] = []

    async def keep(collection: str, doc: Doc) -> None:
        made.append((collection, await store.put(collection, {**doc, "sample": True})))

    async def batch(n: int) -> None:
        crop, back = names[n % len(names)], today() - timedelta(days=4 + 9 * n)
        if what in ("all", "money"):
            category, amount = SAMPLE_COSTS[n % len(SAMPLE_COSTS)]
            await keep("entries", await farm.add_entry(store, user, "expense", amount=amount + 50 * n, category=category, crop=crop, day=back))  # fmt: skip
            await keep("entries", await farm.add_entry(store, user, "income", amount=9000 + 1500 * n, category="sale", crop=crop, day=back))  # fmt: skip
        if what in ("all", "diary"):
            await keep("entries", await farm.add_entry(store, user, "work", crop=crop, text=SAMPLE_WORK[n % len(SAMPLE_WORK)], day=back))  # fmt: skip
        if what in ("all", "tasks"):
            await keep("tasks", await farm.add_task(store, user, SAMPLE_WORK[n % len(SAMPLE_WORK)], today() + timedelta(days=n + 1), "07:00", crop=crop))  # fmt: skip
        if what in ("all", "alerts"):
            quote = next(iter(ctx.c.market.quotes(crop, near=ctx.here, limit=1)), None)
            await keep("alerts", {"id": new_id("alt"), "user_id": user["id"], "status": "active", "crop": crop, "direction": "above", "price": round((quote or {"modal": 2000})["modal"] * 1.1)})  # fmt: skip
        if what in ("all", "crops"):
            doc, tasks = await farm.start_crop(store, user, crop, today() - timedelta(days=20 + 15 * n), 1, None)
            await keep("crops", doc)
            await asyncio.gather(*(keep("tasks", task) for task in tasks))
        if what in ("all", "market"):
            await keep("listings", await exchange.post(store, user, kind="sell", item=crop, qty=10 + 5 * n, unit="quintal", price=None, per="quintal", want="", note=""))  # fmt: skip

    await asyncio.gather(*(batch(n) for n in range(count)))
    totals: dict[str, int] = {}
    for collection, _ in made:
        totals[collection] = totals.get(collection, 0) + 1
    card = await ctx.save("samples", {"totals": totals}, undo=[_drop(name, doc) for name, doc in made])
    return Result(card, fact=f"Added {len(made)} sample entries")


@tool("{} remove those sample entries")
async def clear_samples(ctx: Context) -> Result:
    totals: dict[str, int] = {}
    for name in ("entries", "tasks", "alerts", "crops", "listings", "fields", "scans", "kept", "pools", "links"):
        rows = [row for row in await ctx.c.store.find(name, user_id=ctx.user["id"], limit=1000) if row.get("sample")]
        await asyncio.gather(*(ctx.c.store.delete(name, row["id"]) for row in rows))
        if rows:
            totals[name] = len(rows)
    return Result(await ctx.save("samples", {"totals": totals, "removed": True}))


@tool("{fact} remember a lasting fact for later talks")
async def remember(ctx: Context, fact: Annotated[str, Field(min_length=3, max_length=200)]) -> Result:
    kept = [item for item in ctx.user.get("memory") or [] if item != fact]
    ctx.user["memory"] = [*kept, fact][-20:]
    await ctx.c.store.put("users", ctx.user)
    return Result()


@tool("{} take back the last saved thing")
async def undo_last(ctx: Context) -> Result:
    rows = await ctx.c.store.find("cards", user_id=ctx.user["id"], limit=12)
    # "Remove that" said after a removal means the thing before it, not to bring the removed one back.
    removing = has("remove", ctx.said)
    card = next(
        (
            row
            for row in rows
            if row.get("undo") and row["status"] == "done" and not (removing and row["kind"] == "removed")
        ),
        None,
    )
    if not card:
        raise LookupError("nothing to undo")
    data = card["data"]
    about = [
        str(data[key])
        for key in ("what", "category", "crop", "title", "name", "who", "item", "amount", "limit", "price")
        if data.get(key)
    ]
    return Result(
        await undo(ctx.c, card), fact=f"Undone as asked, it no longer counts: {card['kind']} {', '.join(about)}"
    )


@tool(
    "{changes: {input name: new value}} correct what was saved last: 'no, 650', 'onion, not wheat', 'yesterday, not today'. Only the inputs that change; never save a second one"
)
async def change_last(ctx: Context, changes: dict[str, Any]) -> Result:
    rows = await ctx.c.store.find("cards", user_id=ctx.user["id"], limit=12)
    card = next((row for row in rows if row.get("undo") and row.get("act") and row["status"] == "done"), None)
    if not card:
        raise LookupError("nothing to change")
    act = card["act"]
    known = inspect.signature(TOOLS[act["type"]]).parameters
    new = {ALIAS.get(act["type"], {}).get(key, key): value for key, value in changes.items()}
    new = {key: value for key, value in new.items() if key in known and value not in (None, "")}
    if not new:
        raise LookupError(f"say what to change: {', '.join(key for key in known if key != 'ctx')}")
    await undo(ctx.c, card)
    ctx.farm = await farm.snapshot(ctx.c.store, ctx.user)
    done = await run(ctx, {**act, **new})
    if done.card:
        return done
    await run(ctx, act)
    raise LookupError(done.fact or "that change does not fit")


@tool("{} the farmer takes back the request in this same sentence")
async def never_mind(ctx: Context) -> Result:
    return Result(ui={"type": "stay"}, fact="Nothing was changed")


@tool('{pace: "slow"|"normal"} speak slower, or at the usual speed again')
async def speak_pace(ctx: Context, pace: Literal["slow", "normal"] = "slow") -> Result:
    return Result(
        ui={"type": "pace", "pace": pace}, fact="The voice is slower now" if pace == "slow" else "Usual speed"
    )


@tool("{} the ready-made tour of the page, only when the farmer says tour")
async def start_tour(ctx: Context) -> Result:
    return Result(ui={"type": "tour"}, fact="")


@tool("{} the farmer says bye or stop")
async def end_talk(ctx: Context) -> Result:
    return Result(ui={"type": "end"})


async def undo(c: Container, card: Doc) -> Doc:
    for step in card.get("undo") or []:
        now_row = await c.store.get("pools", step["id"]) if step["collection"] == "pools" else None
        if now_row and (before := step.get("before") or {"members": [], "status": "closed"}):
            # Only this farmer's place in a shared truck goes back; others may have joined since.
            who = card["user_id"]
            old = [row for row in before["members"] if row["user_id"] == who]
            rest = [row for row in now_row["members"] if row["user_id"] != who]
            crew = [*old, *rest]
            owner = who if old and before.get("user_id") == who else rest[0]["user_id"] if rest else now_row["user_id"]
            keep = now_row["user_id"] if any(row["user_id"] == now_row["user_id"] for row in rest) else owner
            await c.store.put(
                "pools", {**now_row, "members": crew, "user_id": keep, "status": "open" if crew else "closed"}
            )
        elif step.get("before"):
            await c.store.put(step["collection"], step["before"])
        else:
            await c.store.delete(step["collection"], step["id"])
    return await c.store.put("cards", {**card, "status": "undone", "undo": []})


async def confirm(c: Container, user: Doc, card: Doc) -> Doc:
    """Publish a waiting card. Only listings wait, because other people will see them."""
    if card["kind"] != "listing" or card["status"] != "waiting":
        return card
    keys = ("kind", "item", "qty", "unit", "price", "per", "want", "note")
    listing = await exchange.post(c.store, user, **{key: card["data"].get(key) for key in keys})
    return await c.store.put("cards", {**card, "status": "done", "undo": [_drop("listings", listing)]})

"""Voice tools for what the pages offer by touch: lists, changes, removals, offers, land, papers and downloads."""

import re
from datetime import date, timedelta
from typing import Annotated, Literal

from pydantic import BeforeValidator, Field

from app.agent import heard
from app.agent.tools import (
    AnyCrop,
    Clock,
    Context,
    Crop,
    Day,
    MaybeNumber,
    Result,
    _drop,
    _number,
    rupees,
    tool,
    undo_last,
)  # fmt: skip
from app.core.clock import today
from app.domain import crops, geo
from app.services import doctor, exchange, forms, push, schemes
from app.services.life.labels import sound
from app.store import Doc

ACRES = {
    "acre": 1, "hectare": 2.47105, "guntha": 0.025, "bigha_up": 0.625, "bigha_wb": 0.33, "cent": 0.01,
    "square metre": 0.000247105,
}  # fmt: skip
PLACED = {"bigha_up": "bigha in Uttar Pradesh", "bigha_wb": "bigha in West Bengal"}
LISTED = {"diary": "past diary entries of finished work", "money": "past income and expense entries"}
HOME = {
    "task": "tasks", "entry": "entries", "alert": "alerts", "crop": "crops", "listing": "listings", "land": "fields",
}  # fmt: skip


def _words(text: str) -> set[str]:
    return {word for word in re.split(r"\W+", f"{geo.plain(text)} {text.casefold()}") if len(word) > 1}


def _label(row: Doc) -> str:
    keys = ("title", "text", "item", "name", "category", "note", "farmer", "want")
    return " ".join(str(row.get(key) or "") for key in keys)


def pick(rows: list[Doc], name: str) -> list[Doc]:
    """Rows that match what the farmer called them, best match first."""
    if not name.strip():
        return rows
    crop, words, amounts = crops.resolve(name), _words(name), set(re.findall(r"\d+", name.replace(",", "")))

    def points(row: Doc) -> int:
        text = _label(row)
        value = f"{row.get('amount') or row.get('price') or 0:.0f}"
        return (
            2 * len(words & _words(text))
            + 3 * (name.casefold() in text.casefold())
            + 2 * bool(crop and row.get("crop") == crop)
            + 2 * (value in amounts)
        )

    scored = sorted(((points(row), index) for index, row in enumerate(rows)), key=lambda pair: (-pair[0], pair[1]))
    found = [rows[index] for score, index in scored if score]
    if found or crop:
        return found
    # The same name in another script, such as Sunita and सुनिता.
    asked = {sound(word) for word in name.split()} - {""}
    alike = {
        index for index, row in enumerate(rows) if asked & {sound(word) for word in str(row.get("name") or "").split()}
    }
    return [rows[index] for index in sorted(alike)] if len(min(asked, key=len, default="")) > 1 else []


def _row(row: Doc) -> Doc:
    keys = (
        "id", "title", "text", "item", "name", "kind", "category", "crop", "day", "time", "amount", "price", "per",
        "direction", "problem", "count", "status", "acres", "sown",
    )  # fmt: skip
    return {key: row[key] for key in keys if row.get(key) not in (None, "")}


def _told(row: Doc) -> str:
    parts = [row.get(k) for k in ("day", "time", "title", "text", "item", "name", "problem", "category", "crop")]
    money = row.get("amount") or row.get("price")
    return " ".join(str(part) for part in [*parts, money and rupees(money)] if part)


@tool(
    '{what: "tasks"|"diary"|"money"|"alerts"|"crops"|"listings"|"checks"|"disease_nearby", day?, query?: only when they name a word to search} list what is saved: work or reminders of a day, diary, entries, price alerts, own listings, old photo checks, disease seen by farmers nearby',
    lookup=True,
)
async def show_list(
    ctx: Context, what: Literal["tasks", "diary", "money", "alerts", "crops", "listings", "checks", "disease_nearby"],
    day: Day | None = None, query: str = "",
) -> Result:  # fmt: skip
    store, uid, kept = ctx.c.store, ctx.user["id"], ctx.farm
    if what == "listings":
        rows = await store.find("listings", user_id=uid, status="open", limit=50)
    elif what == "checks":
        rows = await store.find("scans", user_id=uid, limit=20)
    elif what == "disease_nearby":
        rows = await doctor.nearby(store, ctx.user)
    elif what in ("diary", "money"):
        rows = [row for row in kept["entries"] if bool(row.get("amount")) == (what == "money")]
    else:
        rows = kept[what]
    if day:
        late = what == "tasks" and day == today()
        rows = [row for row in rows if row.get("day") == day.isoformat() or late and row["day"] < day.isoformat()]
    rows = pick(rows, query) if query else rows
    card = await ctx.save(
        "list",
        {"what": what, "day": day.isoformat() if day else "", "total": len(rows), "rows": [*map(_row, rows[:8])]},
    )
    return Result(card, fact=f"{len(rows)} {LISTED.get(what, what)}: " + "; ".join(map(_told, rows[:5])), lookup=True)


@tool('{title, day?: YYYY-MM-DD, time?: "HH:MM"} move an open reminder or task to another day or time')
async def change_task(ctx: Context, title: str, day: Day | None = None, time: Clock = None) -> Result:
    found = pick(ctx.farm["tasks"], title)
    if not found:
        raise LookupError("no matching task")
    before = found[0]
    moved = day or (date.fromisoformat(before["day"]) if time else today() + timedelta(days=1))
    task = await ctx.c.store.put("tasks", {**before, "day": moved.isoformat(), "time": time or before.get("time")})
    card = await ctx.save("task", task, undo=[{"collection": "tasks", "id": task["id"], "before": before}])
    return Result(card, fact=f"Moved {task['title']} to {task['day']} {task['time'] or ''}")


@tool(
    '{what: "task"|"entry"|"alert"|"crop"|"listing"|"land"|"claim"|"bill", name, all?: bool} delete one saved thing by name, or all of that kind only when they say all; entry is a diary, expense or income line, claim is a crop loss report'
)
async def remove(
    ctx: Context, what: Literal["task", "entry", "alert", "crop", "listing", "land", "claim", "bill"], name: str = "",
    all: bool = False,
) -> Result:  # fmt: skip
    store = ctx.c.store
    if ctx.said:
        all = all and bool(heard.ALL.search(ctx.said))
        name = name or ", ".join(crops.mentioned(ctx.said)[:1])
    if what in ("claim", "bill"):
        return await _remove_kept(ctx, what, name, all)
    if not all and (not name or not re.sub(r"\W", "", heard.IT.sub("", name))):
        return await undo_last(ctx)
    listed = await store.find("listings", user_id=ctx.user["id"], status="open", limit=50)
    kept = {**ctx.farm, "listings": listed}
    found = pick(kept[HOME[what]], name if not all or crops.resolve(name) else "")
    if not found and name and not all:
        what = next((other for other in HOME if pick(kept[HOME[other]], name)), what)
        found = pick(kept[HOME[what]], name)
    kind = HOME[what]
    if not found or not (all or name or len(found) == 1):
        raise LookupError(f"no matching {what}")
    gone = [(kind, row) for row in (found if all else found[:1])]
    if what == "crop":
        ids = {row["id"] for _, row in gone}
        gone += [("tasks", task) for task in ctx.farm["tasks"] if task.get("crop_id") in ids]
    for collection, row in gone:
        await store.delete(collection, row["id"])
    main = [row for collection, row in gone if collection == kind]
    card = await ctx.save(
        "removed",
        {"what": what, "total": len(main), "rows": [*map(_row, main[:4])]},
        undo=[{"collection": collection, "id": row["id"], "before": row} for collection, row in gone],
    )
    return Result(card, fact=f"Removed {what}: " + "; ".join(map(_told, main[:3])))


async def _remove_kept(ctx: Context, what: str, name: str, all: bool) -> Result:
    """Loss reports and bills live among the kept things; the newest one is meant unless a crop is named."""
    rows = await ctx.c.store.find("kept", user_id=ctx.user["id"], limit=500)
    rows = sorted((row for row in rows if row["kind"] == f"{what}s"), key=lambda row: row.get("at") or "", reverse=True)
    crop = crops.resolve(name) if name else None
    rows = [row for row in rows if not crop or row["value"].get("crop") == crop]
    if not rows:
        raise LookupError(f"no {what} is saved")
    gone = rows if all else rows[:1]
    for row in gone:
        await ctx.c.store.delete("kept", row["id"])
    shown = [{"crop": row["value"].get("crop"), "day": (row.get("at") or "")[:10]} for row in gone[:4]]
    undo = [{"collection": "kept", "id": row["id"], "before": row} for row in gone]
    return Result(
        await ctx.save("removed", {"what": what, "total": len(gone), "rows": shown}, undo=undo),
        fact=f"Removed the {what} of {shown[0]['crop']}",
    )


@tool(
    "{item, farmer?, text?, price?} send an offer to a farmer who listed that item; only when they ask to buy, take or offer on a listing"
)
async def make_offer(
    ctx: Context, item: Annotated[str, Field(min_length=2, max_length=80)], farmer: str = "", text: str = "",
    price: MaybeNumber = None,
) -> Result:  # fmt: skip
    rows = [row for row in await exchange.browse(ctx.c.store, ctx.c.market, ctx.user, query=item) if not row["mine"]]
    rows = pick(rows, farmer) if farmer else rows
    real = [row for row in rows if not row.get("sample")]
    if not real:
        raise LookupError("only sample listings match, nobody to send it to yet" if rows else "nobody listed that yet")
    saved = await exchange.offer(ctx.c.store, ctx.user, real[0]["id"], text, price)
    await push.send(ctx.c, saved["owner_id"], saved["farmer"], f"{saved['item']}: {saved['text']}", "exchange")
    row = {**saved, "farmer": real[0]["farmer"], "village": real[0].get("village"), "received": False}
    card = await ctx.save("offers", {"rows": [row]}, undo=[_drop("offers", saved)])
    return Result(
        card, fact=f"Offer sent to {real[0]['farmer']} for {saved['item']}. Phone numbers show once they accept"
    )


@tool("{} offers received and sent on listings, with their status", lookup=True)
async def show_offers(ctx: Context) -> Result:
    rows = await exchange.inbox(ctx.c.store, ctx.user)
    told = "; ".join(
        f"{'from ' + r['farmer'] if r['received'] else 'sent'} for {r['item']} {r['price'] and rupees(r['price']) or ''} {r['text']}: {r['status']}"
        for r in rows[:4]
    )
    return Result(await ctx.save("offers", {"rows": rows[:6]}), fact=f"Offers: {told or 'none yet'}", lookup=True)


@tool("{accept: bool, name?: farmer or item} accept or decline an offer received")
async def answer_offer(ctx: Context, accept: bool, name: str = "") -> Result:
    rows = [r for r in await exchange.inbox(ctx.c.store, ctx.user) if r["received"] and r["status"] == "sent"]
    found = pick(rows, name)
    if not found:
        raise LookupError("no matching offer")
    if not name and len(found) > 1:
        raise LookupError(f"several offers wait, ask which: {', '.join(r['farmer'] for r in found[:4])}")
    saved = await exchange.answer(ctx.c.store, ctx.user, found[0]["id"], accept)
    if accept:
        await push.send(ctx.c, saved["user_id"], saved["item"], "Offer accepted. Open the app to call.", "exchange")
    rows = [r for r in await exchange.inbox(ctx.c.store, ctx.user) if r["id"] == saved["id"]]
    return Result(await ctx.save("offers", {"rows": rows}), fact=f"Offer from {saved['farmer']} {saved['status']}")


@tool("{who} open the phone dialer: a help line, or a farmer whose offer is accepted")
async def call(ctx: Context, who: str) -> Result:
    known = [r["contact"] for r in await exchange.inbox(ctx.c.store, ctx.user) if (r.get("contact") or {}).get("phone")]
    friend = next(iter(pick(known, who)), None)
    if friend:
        row = {"name": friend["name"] or who, "number": friend["phone"], "for": ""}
    else:
        words = {word for word in _words(who) if len(word) > 2}
        score, row = max(
            ((len(words & _words(f"{c['name']} {c['for']}")), c) for c in schemes.CONTACTS), key=lambda p: p[0]
        )
        if not score:
            raise LookupError(f"no number for {who}; a farmer's number shows once an offer is accepted")
    number = re.sub(r"[^\d+]", "", row["number"])
    return Result(await ctx.save("contact", {"rows": [row]}), ui={"type": "call", "number": number},
                  fact=f"Dialer opened with the number of {row['name']}, {' '.join(str(row['number']))}; the farmer presses the call button")  # fmt: skip


SOIL = re.compile("soil|mitti|maati|मिट्टी|मृदा|माती|মাটি|மண்|నేల|మట్టి|ಮಣ್ಣ|മണ്ണ|માટી|ਮਿੱਟੀ|ମାଟି", re.I)


@tool(
    '{layer?: "farm"|"photo"|"height"|"flow", grow?: bool, crop?, name?, work?: "plough"|"level"|"sow"|"fertilise"|"spray"|"drone"|"harvest"|"carry", sky?: "rain"|"storm"|"hail"|"gale"|"heat"|"frost", look?: "corner"|"top"|"walk", roots?: bool} the farm in 3D: satellite photo, slope, where rain water flows, watch the crop grow, try another crop, see the tractor or drone do a work, see what a storm or heat does, walk in it, dig to the roots',
    lookup=True,
)
async def show_land(
    ctx: Context, layer: Literal["farm", "photo", "height", "flow"] = "farm", grow: bool = False, crop: AnyCrop = None,
    name: str = "", work: Literal["", "plough", "level", "sow", "fertilise", "spray", "drone", "harvest", "carry"] = "",
    sky: Literal["", "rain", "storm", "hail", "gale", "heat", "frost"] = "",
    look: Literal["corner", "top", "walk"] = "corner", roots: bool = False,
) -> Result:  # fmt: skip
    fields = pick(ctx.farm["fields"], name) or ctx.farm["fields"]
    if not fields:
        return Result(
            ui={"type": "open", "screen": "mark"},
            fact="No land is marked yet, so the map is open. The farmer can say the size in acres to draw it, or tap the corners",
        )
    field, growing = fields[0], next(iter(ctx.farm["crops"]), None)
    soil = field.get("soil") or {}
    height = (field.get("height") or {}).get("values") or []
    drop = round(max(height) - min(height), 1) if height else None
    place = field.get("place") or {}
    data = {
        "field_id": field["id"], "name": field["name"], "acres": field["acres"], "layer": layer, "grow": grow,
        "crop": crop or (growing or {}).get("crop") or ctx.main_crop, "age": (growing or {}).get("age") if crop in (None, (growing or {}).get("crop")) else None,
        "soil": soil.get("texture"), "ph": soil.get("ph"), "drop": drop,
        "work": work, "sky": sky, "look": "corner" if work or sky else look, "roots": roots,
        "place": ", ".join(str(place[key]) for key in ("village", "district") if place.get(key)),
    }  # fmt: skip
    trial = work or sky or roots or layer == "flow"
    told = [] if trial else [f"The farm {field['name']} is {field['acres']} acre and is shown in 3D"]
    told += [f"soil {soil['texture']}, pH {soil['ph']}"] if soil.get("texture") else []
    if not soil.get("texture") and SOIL.search(ctx.said):
        told += ["the soil map has no reading for this place, so a soil test from the nearest lab is the way to know"]
    told += [f"{drop} metre between its highest and lowest point"] if layer == "height" and drop is not None else []
    told += [f"{data['crop']} is shown growing on it"] if data["crop"] and (grow or crop) else []
    told += [f"the picture shows the {work} work going row by row"] if work else []
    told += [f"the picture shows what {sky} looks like on this field; it is a try-out, not a forecast"] if sky else []
    told += ["the picture shows where rain water would run and collect"] if layer == "flow" else []
    told += ["the soil is cut open to show the roots"] if roots else []
    fact = "; ".join(told)
    return Result(await ctx.save("land", data), fact=fact, lookup=True)


@tool(
    '{value, unit: "acre"|"hectare"|"guntha"|"bigha_up"|"bigha_wb"|"cent"|"square metre"} change a land size to other units; plain bigha is bigha_wb in Bengal or Assam, else bigha_up',
    lookup=True,
)
async def convert_land(
    ctx: Context, value: Annotated[float, BeforeValidator(_number), Field(gt=0, le=1e9)], unit: str = "acre"
) -> Result:
    if unit.startswith("bigha"):
        # A bigha differs by state, so the farmer's own state decides unless another place was named.
        east = (ctx.user.get("state") or "") in ("West Bengal", "Assam", "Tripura")
        unit = "bigha_wb" if east or re.search(r"bengal|assam|बंगाल|বাংলা|অসম", ctx.said, re.I) else "bigha_up"
    if unit not in ACRES:
        raise ValueError("unknown land unit")
    rows = [
        {"unit": name, "value": round(value * ACRES[unit] / size, 3)} for name, size in ACRES.items() if name != unit
    ]
    fact = f"{value:g} {PLACED.get(unit, unit)} = " + ", ".join(
        f"{row['value']:g} {PLACED.get(row['unit'], row['unit'])}" for row in rows[:4]
    )
    return Result(await ctx.save("units", {"value": value, "unit": unit, "rows": rows}), fact=fact, lookup=True)


@tool("{crop, price?: per quintal, acres?} likely yield, cost and profit of a crop", lookup=True)
async def crop_profit(ctx: Context, crop: Crop, price: MaybeNumber = None, acres: MaybeNumber = None) -> Result:
    info, acres = crops.BY_ID[crop], acres or ctx.user.get("land_acres") or 1
    quote = next(iter(ctx.c.market.quotes(crop, near=ctx.here, limit=1)), None)
    price = price or (quote or {}).get("modal")
    each = sum(info["yield_q_acre"]) / 2
    amount, cost = round(each * acres, 1), round(info["cost_acre"] * acres)
    data = {
        "crop": crop, "acres": acres, "yield": amount, "cost": cost, "price": price,
        "gain": round(amount * price - cost) if price else None, "even": round(info["cost_acre"] / each),
    }  # fmt: skip
    fact = f"{crop} on {acres:g} acre: yield about {amount:g} quintal, cost {rupees(cost)}, " + (
        f"at {rupees(price)}/quintal profit {rupees(data['gain'])}, " if price else ""
    )
    return Result(await ctx.save("profit", data), fact=f"{fact}break-even {rupees(data['even'])}", lookup=True)


@tool(
    "{form: "
    + "|".join(f'"{key}"' for key in forms.FORMS)
    + "} show the finished paper of a form, ready to save as PDF"
)
async def show_paper(ctx: Context, form: str) -> Result:
    if form not in forms.FORMS:
        raise LookupError("no such form")
    saved = await ctx.c.store.get("forms", f"frm_{ctx.user['id']}_{form}")
    view = forms.view(form, saved["values"] if saved else forms.prefill(form, ctx.user, ctx.farm))
    missing = f", {len(view['missing'])} answers still empty" if view["missing"] else ""
    return Result(await ctx.save("form", {**view, "paper": True}), fact=f"{view['title']} paper is on screen{missing}")


@tool('{what: "accounts"|"all"} save a file on the phone: money sheet, or every record')
async def download(ctx: Context, what: Literal["accounts", "all"] = "accounts") -> Result:
    rows = [row for row in ctx.farm["entries"] if row.get("amount")]
    card = await ctx.save("file", {"what": what, "count": len(rows)})
    return Result(card, ui={"type": "download", "what": what}, fact="File saved on the phone")


@tool("{} sign out of the app, only when asked for exactly that; to delete the account open_screen profile instead")
async def sign_out(ctx: Context) -> Result:
    return Result(ui={"type": "sign_out"}, fact="Signed out")

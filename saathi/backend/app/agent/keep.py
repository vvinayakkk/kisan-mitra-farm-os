"""Voice tools for the small things pages keep: scheme papers and applications, dues, budgets, crop stock, alert pauses."""

import re
from typing import Annotated, Literal

from pydantic import Field

from app.agent.manage import pick
from app.agent.tools import AnyCrop, Context, Crop, Day, MaybeNumber, Money, Result, rupees, tool
from app.core.clock import iso_now, today
from app.core.ids import new_id
from app.services import schemes
from app.store import Doc

COSTS = Literal["seed", "fertiliser", "pesticide", "labour", "diesel", "machine", "water", "transport", "other"]
PAPERS = {
    "aadhaar": "aadhaar|aadhar|adhar|आधार", "land": r"land|7/12|satbara|khata|ज़मीन|जमीन|सातबारा", "statements": "statement",
    "bank": "bank|passbook|बैंक|पासबुक", "mobile": "mobile|मोबाइल", "pan": r"\bpan\b|पैन", "project": "project", "sowing": "sowing",
    "caste": "caste|जाति|जात", "animal": "animal", "members": "member", "shg": "shg", "cropdetails": "crop details",
    "photos": "photo|फोटो", "quote": "quotation", "receipt": "receipt", "watersource": "water source",
}  # fmt: skip


async def _keep(ctx: Context, kind: str, key: str, value: Doc | None, shown: Doc) -> Doc:
    """Save one kept thing the way its page does, and the card that shows it and can take it back."""
    store, doc_id = ctx.c.store, f"kpt_{ctx.user['id']}_{kind}_{key}"
    before = await store.get("kept", doc_id)
    if value is None:
        await store.delete("kept", doc_id)
    else:
        await store.put(
            "kept",
            {"id": doc_id, "user_id": ctx.user["id"], "kind": kind, "key": key, "value": value, "at": iso_now()},
        )
    step = {"collection": "kept", "id": doc_id, **({"before": before} if before else {})}
    return await ctx.save("kept", {"what": kind, **shown}, undo=[step])


async def _kept(ctx: Context, kind: str) -> list[Doc]:
    rows = await ctx.c.store.find("kept", user_id=ctx.user["id"], limit=500)
    return [{**row["value"], "key": row["key"]} for row in rows if row["kind"] == kind]


def _scheme(name: str) -> Doc:
    points, found = max(((schemes.score(row, name), row) for row in schemes.SCHEMES), key=lambda pair: pair[0])
    if not points:
        raise LookupError(f"no scheme called {name}")
    return found


@tool(
    '{scheme, status?: "ready"|"applied"|"checking"|"approved"|"paid"|"refused", number?} the farmer HAS applied for a scheme, or tells where '
    "the application stands: mark it so on the schemes page"
)
async def track_scheme(
    ctx: Context, scheme: Annotated[str, Field(min_length=2, max_length=80)],
    status: Literal["ready", "applied", "checking", "approved", "paid", "refused"] = "applied", number: str = "",
) -> Result:  # fmt: skip
    plan = _scheme(scheme)
    old = next((row for row in await _kept(ctx, "applications") if row["key"] == plan["id"]), {})
    claim = {"on": today().isoformat(), **{k: v for k, v in old.items() if k != "key"}, "status": status}
    claim |= {"number": number[:40]} if number else {}
    card = await _keep(ctx, "applications", plan["id"], claim, {"name": plan["name"], "status": status})
    return Result(card, fact=f"{plan['name']} is marked as {status} on the schemes page")


@tool("{paper, have?: bool} tick a paper (Aadhaar, land record, bank passbook...) as found, or not yet found")
async def have_paper(
    ctx: Context, paper: Annotated[str, Field(min_length=2, max_length=80)], have: bool = True
) -> Result:
    names = {name for scheme in schemes.SCHEMES for name in scheme["documents"]}
    asked = (key for text in (paper, ctx.said) for key, pattern in PAPERS.items() if re.search(pattern, text, re.I))
    key = next(asked, "")
    name = next((name for name in sorted(names, key=len) if key and re.search(PAPERS[key], name, re.I)), "")
    if not name:
        raise LookupError(f"no scheme asks for a paper called {paper}")
    opens = sum(any(re.search(PAPERS[key], line, re.I) for line in scheme["documents"]) for scheme in schemes.SCHEMES)
    card = await _keep(ctx, "papers", key, {"state": "have" if have else "need"}, {"name": name, "have": have})
    return Result(card, fact=f"{name} is ticked as {'found' if have else 'still to get'}; {opens} schemes ask for it")


@tool(
    '{who, amount, way: "get"|"give", due?: YYYY-MM-DD, note?} udhaar, a due between people: get = they owe the farmer, give = the farmer '
    "owes them. Money owed is this, never add_money"
)
async def add_due(
    ctx: Context, who: Annotated[str, Field(min_length=1, max_length=40)], amount: Money,
    way: Literal["get", "give"] = "get", due: Day | None = None, note: str = "",
) -> Result:  # fmt: skip
    value = {"who": who, "amount": round(amount), "way": way, "note": note[:60]}
    value |= {"due": due.isoformat()} if due else {}
    card = await _keep(ctx, "dues", new_id("due")[-8:], value, {"who": who, "amount": round(amount), "way": way})
    told = f"{who} owes the farmer {rupees(amount)}" if way == "get" else f"The farmer owes {who} {rupees(amount)}"
    return Result(card, fact=f"Written in the dues: {told}")


@tool("{who, amount?} a due was paid back: part of it with an amount, all of it without")
async def pay_due(ctx: Context, who: str, amount: MaybeNumber = None) -> Result:
    rows = [{**row, "name": row["who"]} for row in await _kept(ctx, "dues") if not row.get("done")]
    found = next(iter(pick(rows, who)), None)
    if not found:
        raise LookupError(f"no open due with {who}")
    due = {key: value for key, value in found.items() if key not in ("key", "name")}
    left = due["amount"] - sum(part["amount"] for part in due.get("paid") or [])
    paid = min(left, amount or left)
    due["paid"] = [*(due.get("paid") or []), {"amount": paid, "day": today().isoformat()}]
    due |= {"done": True} if paid >= left else {}
    shown = {"who": due["who"], "amount": round(left - paid), "way": due["way"], "paid": round(paid)}
    card = await _keep(ctx, "dues", found["key"], due, shown)
    return Result(card, fact=f"{rupees(paid)} paid in the due with {due['who']}, {rupees(left - paid)} is left")


@tool(
    '{category: "seed"|"fertiliser"|"pesticide"|"labour"|"diesel"|"machine"|"water"|"transport"|"other", limit} set the budget, the most to '
    "spend in a year on one kind of cost; nothing was spent, so never add_money"
)
async def set_budget(ctx: Context, category: COSTS, limit: Money) -> Result:
    shown = {"category": category, "limit": round(limit)}
    card = await _keep(ctx, "budget", category, {"limit": round(limit)}, shown)
    return Result(card, fact=f"The yearly {category} budget is {rupees(limit)} now")


@tool("{crop, quantity: quintals} how much of a crop lies stored at home now, for the market page")
async def set_stock(ctx: Context, crop: Crop, quantity: Annotated[float, Field(ge=0, le=5000)]) -> Result:
    card = await _keep(ctx, "mk_stock", crop, {"qty": quantity}, {"crop": crop, "qty": quantity})
    return Result(card, fact=f"{quantity:g} quintal {crop} is noted as stored at home")


@tool('{status: "paused"|"active", crop?} pause a price alert, or start it again')
async def change_alert(ctx: Context, status: Literal["paused", "active"], crop: AnyCrop = None) -> Result:
    rows = await ctx.c.store.find("alerts", user_id=ctx.user["id"], limit=50)
    rows = [row for row in rows if row["status"] != status and (not crop or row["crop"] == crop)]
    if not rows:
        raise LookupError("no such price alert")
    for row in rows:
        await ctx.c.store.put("alerts", {**row, "status": status})
    first = rows[0]
    shown = {
        "what": "alerts",
        "crop": first["crop"],
        "price": first["price"],
        "direction": first["direction"],
        "status": status,
    }
    card = await ctx.save(
        "kept", shown, undo=[{"collection": "alerts", "id": row["id"], "before": row} for row in rows]
    )
    return Result(card, fact=f"{len(rows)} price alert for {first['crop']} is {status} now")


@tool("{first, second} compare two schemes side by side on the schemes page")
async def compare_schemes(ctx: Context, first: str, second: str) -> Result:
    one, two = _scheme(first), _scheme(second)
    told = " Against: ".join(f"{row['name']}: {row['amount'] or row['benefit']}" for row in (one, two))
    return Result(ui={"type": "open", "screen": "schemes", "view": f"{one['id']}~{two['id']}"},
                  fact=f"Both are open side by side. {told}")  # fmt: skip

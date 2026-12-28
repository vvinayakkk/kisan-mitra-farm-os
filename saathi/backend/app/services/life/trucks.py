"""Farmers who fill one truck together. Hire rates are usual ones, shown to the farmer as an estimate."""

from datetime import date

from app.core.clock import today
from app.core.ids import new_id
from app.domain import crops, geo
from app.services.market import Market
from app.store import Doc, DocumentStore

VEHICLES = (("pickup", 15, 16), ("tempo", 40, 24), ("truck", 100, 36))
LEAST, REACH, DRIVE = 700, 40, 250


def hire(quintals: float, km: float) -> tuple[str, int, int]:
    """The smallest vehicle that takes the load, how much it holds and what the trip costs."""
    name, room, rate = next((row for row in VEHICLES if row[1] >= quintals), VEHICLES[-1])
    return name, room, round(max(LEAST, km * rate) / 10) * 10


def shares(pool: Doc) -> Doc:
    """What each farmer pays together and alone."""
    total = sum(row["qty"] for row in pool["members"])
    vehicle, room, cost = hire(total, pool["km"])
    rows = []
    for row in pool["members"]:
        alone, part = hire(row["qty"], pool["km"])[2], round(cost * row["qty"] / total) if total else 0
        rows.append({**row, "alone": alone, "part": part, "saved": max(0, alone - part)})
    return {
        **pool,
        "members": rows,
        "total": round(total, 1),
        "vehicle": vehicle,
        "room": room,
        "cost": cost,
        "fill": round(min(1, total / room), 2),
        "saved": sum(row["saved"] for row in rows),
    }


def shown(pool: Doc, user: Doc) -> Doc:
    """The pool as one farmer may see it: first names and villages, no ids."""
    view = shares(pool)
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    view["mine"] = any(row["user_id"] == user["id"] for row in view["members"])
    view["owner"] = pool["user_id"] == user["id"]
    view["away"] = round(geo.distance_km(here, (pool["lat"], pool["lon"]))) if here and pool.get("lat") else None
    view["members"] = [
        {
            **{k: v for k, v in row.items() if k != "user_id"},
            "name": str(row["name"]).split()[0],
            "me": row["user_id"] == user["id"],
        }
        for row in view["members"]
    ]
    return {k: v for k, v in view.items() if k not in ("user_id", "lat", "lon")}


async def browse(store: DocumentStore, user: Doc) -> list[Doc]:
    rows = [
        shown(row, user)
        for row in await store.find("pools", status="open", limit=300)
        if row["day"] >= today().isoformat()
    ]
    rows = [row for row in rows if row["mine"] or row["away"] is None or row["away"] <= REACH]
    return sorted(rows, key=lambda row: (not row["mine"], row["day"], row["away"] or 0))[:20]


def _member(user: Doc, qty: float) -> Doc:
    return {
        "user_id": user["id"],
        "name": user.get("name") or "Farmer",
        "village": user.get("village") or "",
        "qty": round(qty, 1),
        "demo": bool(user.get("demo")),
    }


def goal(market: Market, user: Doc, crop: str, mandi: str = "") -> Doc | None:
    """The mandi asked for, else the one within a day's drive that leaves the most after transport."""
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    if mandi and (found := market.quotes(crop, near=here, place=mandi, limit=1)):
        return found[0]
    rows = market.quotes(crop, near=here, limit=60, sort="net" if here else "high")
    near = [row for row in rows if (row.get("km") or 0) <= DRIVE]
    return next(iter(near or market.quotes(crop, near=here, limit=1)), None)


async def create(
    store: DocumentStore, market: Market, user: Doc, crop: str, qty: float, day: date | None, mandi: str = ""
) -> Doc:
    quote = goal(market, user, crop, mandi)
    if not quote:
        raise LookupError("no mandi price for this crop near you")
    return await store.put(
        "pools",
        {
            "id": new_id("pol"),
            "user_id": user["id"],
            "status": "open",
            "crop": crop,
            "mandi": quote["name"],
            "price": quote["modal"],
            "km": round(quote.get("km") or 40),
            "day": max(day or today(), today()).isoformat(),
            "lat": user.get("lat"),
            "lon": user.get("lon"),
            "members": [_member(user, qty)],
            "demo": bool(user.get("demo")),
        },
    )


async def join(store: DocumentStore, user: Doc, pool_id: str, qty: float) -> tuple[Doc, Doc]:
    pool = await store.get("pools", pool_id)
    if not pool or pool["status"] != "open":
        raise LookupError("this truck is closed")
    others = [row for row in pool["members"] if row["user_id"] != user["id"]]
    if sum(row["qty"] for row in others) + qty > VEHICLES[-1][1]:
        raise ValueError("this truck has no room for that much")
    return pool, await store.put("pools", {**pool, "members": [*others, _member(user, qty)]})


async def leave(store: DocumentStore, user: Doc, pool_id: str) -> tuple[Doc, Doc]:
    pool = await store.get("pools", pool_id)
    if not pool or not any(row["user_id"] == user["id"] for row in pool["members"]):
        raise LookupError("you are not in this truck")
    rest = [row for row in pool["members"] if row["user_id"] != user["id"]]
    status = "open" if rest and pool["user_id"] != user["id"] else "closed"
    return pool, await store.put("pools", {**pool, "members": rest, "status": status})


def crop_names(rows: list[Doc], language: str) -> str:
    return ", ".join(dict.fromkeys(crops.label(row["crop"], language) for row in rows))

"""Farmers who fill one truck together. Hire rates are usual ones, shown to the farmer as an estimate."""

from datetime import date

from app.core.clock import today
from app.core.ids import new_id
from app.domain import crops, geo
from app.services.market import Market
from app.store import Doc, DocumentStore

VEHICLES = (("pickup", 15, 16), ("tempo", 40, 24), ("truck", 100, 36))
LEAST, REACH, FAR = 700, 40, 250


def hire(quintals: float, km: float) -> tuple[str, int, int]:
    """The smallest vehicle that takes the load, how much it holds and what the trip costs."""
    name, room, rate = next((row for row in VEHICLES if row[1] >= quintals), VEHICLES[-1])
    return name, room, round(max(LEAST, km * rate) / 10) * 10


def split(rows: list[Doc], cost: float) -> list[Doc]:
    """Each pays by weight, but never more than going alone; what is left goes to those who still gain."""
    parts, open_, left = [0.0] * len(rows), [i for i, row in enumerate(rows) if row["qty"]], float(cost)
    while open_ and left > 0.5:
        weight, given = sum(rows[i]["qty"] for i in open_), left
        for i in open_:
            parts[i] = min(rows[i]["alone"], parts[i] + given * rows[i]["qty"] / weight)
        left = cost - sum(parts)
        open_ = [i for i in open_ if parts[i] < rows[i]["alone"] - 0.5]
    return [
        {**row, "part": round(part), "saved": max(0, row["alone"] - round(part))}
        for row, part in zip(rows, parts, strict=True)
    ]


def shares(pool: Doc) -> Doc:
    """What each farmer pays together and alone."""
    total = sum(row["qty"] for row in pool["members"])
    vehicle, room, cost = hire(total, pool["km"])
    rows = split([{**row, "alone": hire(row["qty"], pool["km"])[2]} for row in pool["members"]], cost)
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


def trial(view: Doc, qty: float) -> tuple[int, int]:
    """What this load would pay in the truck, and alone."""
    others = [row for row in view["members"] if not row.get("me")]
    pool = shares({"km": view["km"], "members": [*others, {"qty": qty, "me": True}]})
    mine = pool["members"][-1]
    return mine["part"], mine["alone"]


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
            "phone": row.get("phone") or "" if view["mine"] else "",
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
        "phone": "" if user.get("demo") else user.get("phone") or "",
        "demo": bool(user.get("demo")),
    }


def goal(market: Market, user: Doc, crop: str, mandi: str = "") -> Doc | None:
    """The mandi asked for, else the one within a day's drive that leaves the most after transport."""
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    if mandi:
        found = [row for row in market.quotes(crop, near=here, place=mandi, limit=5) if (row.get("km") or 0) <= FAR]
        return found[0] if found else None
    found = market.outlook(crop, here, user.get("state") or "")
    return found["best"] if found else None


async def create(
    store: DocumentStore, market: Market, user: Doc, crop: str, qty: float, day: date | None, mandi: str = ""
) -> Doc:
    quote = goal(market, user, crop, mandi)
    if not quote:
        raise LookupError(
            f"no mandi called {mandi} takes this crop within {FAR} km"
            if mandi
            else "no mandi price for this crop near you"
        )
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
    # The last one out closes a truck; the same farmer may take that back.
    mine = pool and pool["user_id"] == user["id"] and not pool["members"]
    if not pool or pool["status"] != "open" and not mine:
        raise LookupError("this truck is closed")
    others = [row for row in pool["members"] if row["user_id"] != user["id"]]
    if sum(row["qty"] for row in others) + qty > VEHICLES[-1][1]:
        raise ValueError("this truck has no room for that much")
    return pool, await store.put("pools", {**pool, "status": "open", "members": [*others, _member(user, qty)]})


async def leave(store: DocumentStore, user: Doc, pool_id: str) -> tuple[Doc, Doc]:
    pool = await store.get("pools", pool_id)
    if not pool or not any(row["user_id"] == user["id"] for row in pool["members"]):
        raise LookupError("you are not in this truck")
    rest = [row for row in pool["members"] if row["user_id"] != user["id"]]
    owner = (
        pool["user_id"]
        if any(row["user_id"] == pool["user_id"] for row in rest)
        else rest[0]["user_id"]
        if rest
        else ""
    )
    changed = {"members": rest, "status": "open" if rest else "closed", "user_id": owner or pool["user_id"]}
    return pool, await store.put("pools", {**pool, **changed})


def crop_names(rows: list[Doc], language: str) -> str:
    return ", ".join(dict.fromkeys(crops.label(row["crop"], language) for row in rows))

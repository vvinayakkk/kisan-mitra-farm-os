"""Farmer-to-farmer market: sell, buy, rent, labour, transport and barter, including three-way swaps."""

import hashlib
import random
import re

from app.core.clock import today
from app.core.ids import new_id
from app.domain import crops, geo
from app.services.market import Market
from app.store import Doc, DocumentStore

KINDS = ("sell", "buy", "rent", "labour", "transport", "barter")
FILLER = re.compile(r"\b(?:some|my|of|for|the|a|an|kg|kilo|quintals?|bags?|hours?|days?|\d+)\b", re.I)


def item_key(name: str) -> str:
    found = crops.mentioned(name)
    text = re.sub(r"[^\w\s]", " ", name.casefold())
    if found and not re.search(r"seed|seedling|straw|fodder|plant", text):
        return found[0]
    words = [word.rstrip("s") for word in FILLER.sub(" ", text).split()]
    return " ".join(words[:3])


def unit_of(data: Doc) -> str:
    """What the price is for; a currency written there by mistake falls back to the unit of the goods."""
    per = str(data.get("per") or "").strip()
    return str(data.get("unit") or "") if re.fullmatch(r"\W*|rs\.?|inr|rupees?|total", per, re.I) else per


async def post(store: DocumentStore, user: Doc, **data: object) -> Doc:
    crop = crops.resolve(str(data.get("item") or ""))
    listing = {
        "id": new_id("lst"), "user_id": user["id"], "status": "open", "farmer": user.get("name") or "Farmer",
        "village": user.get("village") or "", "district": user.get("district") or "",
        "state": user.get("state") or "", "lat": user.get("lat"), "lon": user.get("lon"), "crop": crop,
        "key": item_key(str(data.get("item") or "")), "day": today().isoformat(),
        **{key: data.get(key) for key in ("kind", "item", "qty", "unit", "price", "want", "note")},
        "per": unit_of(data),
    }  # fmt: skip
    if listing["want"]:
        listing["want_key"] = item_key(str(listing["want"]))
    return await store.put("listings", listing)


async def browse(
    store: DocumentStore, market: Market, user: Doc, *, kind: str = "", query: str = "", radius: float = 0
) -> list[Doc]:
    """Open listings around the farmer. Other farmers' spots are blurred to about a kilometre."""
    rows = [row for row in await store.find("listings", status="open", limit=400)]
    rows += examples(market, user)
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    wanted = item_key(query) if query else ""
    found = []
    for row in rows:
        if kind and row["kind"] != kind:
            continue
        text = f"{row.get('item')} {row.get('want')} {row.get('note')}".casefold()
        if wanted and wanted not in (row.get("key"), row.get("want_key")) and query.casefold() not in text:
            continue
        item = {**row, "mine": row["user_id"] == user["id"]}
        if row.get("lat") and not item["mine"]:
            item |= {"lat": round(row["lat"], 2), "lon": round(row["lon"], 2)}
        if here and row.get("lat"):
            item["km"] = round(geo.distance_km(here, (item["lat"], item["lon"])), 1)
        if radius and item.get("km", 10**6) > radius:
            continue
        if row.get("crop") and row["kind"] in ("sell", "buy") and row.get("price"):
            item["fair"] = fairness(market, row, here)
        item.pop("phone", None)
        found.append(item)
    return sorted(found, key=lambda row: (bool(row.get("sample")), not row["mine"], row.get("km", 10**6)))


def fairness(market: Market, row: Doc, here: tuple[float, float] | None) -> Doc | None:
    quote = next(iter(market.quotes(row["crop"], near=here, limit=1)), None)
    if not quote or (row.get("per") or row.get("unit") or "") not in ("quintal", "kg"):
        return None
    asked = row["price"] * (100 if (row.get("per") or row.get("unit")) == "kg" else 1)
    gap = round(100 * (asked / quote["modal"] - 1))
    level = "fair" if abs(gap) <= 12 else "high" if gap > 0 else "low"
    return {"gap": gap, "level": level, "mandi": quote["name"], "modal": quote["modal"], "day": quote["day"]}


async def swaps(store: DocumentStore, market: Market, user: Doc, *, with_examples: bool = True) -> list[Doc]:
    """Two-way and three-way exchanges that start and end with this farmer."""
    rows = [row for row in await store.find("listings", status="open", limit=400) if row["kind"] == "barter"]
    if with_examples:
        rows += [row for row in examples(market, user) if row["kind"] == "barter"]
    offers = [row for row in rows if row.get("want_key")]
    mine = [row for row in offers if row["user_id"] == user["id"]]
    others = [row for row in offers if row["user_id"] != user["id"]]
    found = []
    for start in mine:
        for second in others:
            if second["want_key"] != start["key"]:
                continue
            if second["key"] == start["want_key"]:
                found.append([start, second])
                continue
            for third in others:
                if third["user_id"] == second["user_id"] or third["want_key"] != second["key"]:
                    continue
                if third["key"] == start["want_key"]:
                    found.append([start, second, third])
    return [
        {
            "id": hashlib.sha256("".join(row["id"] for row in chain).encode()).hexdigest()[:12],
            "size": len(chain),
            "chain": [{k: row.get(k) for k in ("id", "farmer", "village", "item", "want", "sample")} for row in chain],
        }
        for chain in sorted(found, key=len)[:6]
    ]


async def offer(store: DocumentStore, user: Doc, listing_id: str, text: str, price: float | None = None) -> Doc:
    listing = await store.get("listings", listing_id)
    if not listing or listing["status"] != "open":
        raise LookupError("This listing is closed")
    if listing["user_id"] == user["id"]:
        raise ValueError("This is your own listing")
    return await store.put(
        "offers",
        {
            "id": new_id("off"), "user_id": user["id"], "owner_id": listing["user_id"], "listing_id": listing_id,
            "item": listing["item"], "farmer": user.get("name") or "Farmer", "village": user.get("village") or "",
            "text": text.strip()[:300], "price": price, "status": "sent",
        },
    )  # fmt: skip


async def answer(store: DocumentStore, user: Doc, offer_id: str, accept: bool) -> Doc:
    found = await store.get("offers", offer_id)
    if not found or found["owner_id"] != user["id"]:
        raise LookupError("Offer not found")
    return await store.put("offers", {**found, "status": "accepted" if accept else "declined"})


async def inbox(store: DocumentStore, user: Doc) -> list[Doc]:
    """Offers sent and received. Phone numbers appear only after the owner accepts."""
    rows = [row for row in await store.find("offers", limit=400) if user["id"] in (row["user_id"], row["owner_id"])]
    for row in rows:
        row["received"] = row["owner_id"] == user["id"]
        if row["status"] == "accepted":
            other = await store.get("users", row["user_id"] if row["received"] else row["owner_id"])
            row["contact"] = {"name": (other or {}).get("name"), "phone": (other or {}).get("phone")}
    return rows


def examples(market: Market, user: Doc) -> list[Doc]:
    """Clearly marked sample listings around the farmer, priced from today's nearest mandi quote."""
    here = (user["lat"], user["lon"]) if user.get("lat") else (20.0, 73.8)
    dice = random.Random(f"{round(here[0], 1)}:{round(here[1], 1)}")
    grown = [crop for crop in (user.get("crops") or []) if crop in crops.BY_ID] or ["onion", "wheat"]
    pool = [crop for crop in ("onion", "tomato", "wheat", "gram", "maize", "potato", "soybean") if crop not in grown]
    plan: list[Doc] = []
    for crop in [grown[0], *pool[:4]]:
        quote = next(iter(market.quotes(crop, near=here, limit=1)), None)
        if quote:
            price = round(quote["modal"] * dice.uniform(0.9, 1.12) / 10) * 10
            plan.append({"kind": "sell", "item": crops.BY_ID[crop]["name"], "crop": crop, "qty": dice.randint(5, 60),
                         "unit": "quintal", "price": price, "per": "quintal"})  # fmt: skip
    plan += [
        {"kind": "rent", "item": "Tractor 45 HP with rotavator", "price": 900, "per": "hour"},
        {"kind": "rent", "item": "Power sprayer", "price": 350, "per": "day"},
        {"kind": "rent", "item": "Drone spraying", "price": 450, "per": "acre"},
        {"kind": "labour", "item": "Harvesting group of 8", "price": 450, "per": "day"},
        {"kind": "transport", "item": "Pickup to mandi, 15 quintal", "price": 22, "per": "km"},
        {"kind": "buy", "item": "Cow dung manure", "qty": 4, "unit": "trolley", "price": 2500, "per": "trolley"},
        {"kind": "barter", "item": "Goat manure", "want": crops.BY_ID[grown[0]]["name"]},
        {"kind": "barter", "item": "Tractor hours", "want": "Goat manure"},
        {"kind": "barter", "item": "Wheat straw", "want": crops.BY_ID[grown[0]]["name"]},
    ]
    names = ["Ramesh", "Savita", "Gurpreet", "Lakshmi", "Iqbal", "Meena", "Suresh", "Anita", "Bhaskar", "Kavita"]
    rows = []
    for index, item in enumerate(plan):
        seed = f"sample_{index}"
        rows.append(
            {
                "id": seed, "user_id": seed, "status": "open", "sample": True, "farmer": names[index % len(names)],
                "village": "", "day": today().isoformat(), "lat": round(here[0] + dice.uniform(-0.16, 0.16), 4),
                "lon": round(here[1] + dice.uniform(-0.16, 0.16), 4), "key": item_key(item["item"]),
                **({"want_key": item_key(item["want"])} if item.get("want") else {}), **item,
            }
        )  # fmt: skip
    return rows

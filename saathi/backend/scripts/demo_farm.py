"""Twelve made-up farmers around India, marked as demo, and a sample season for one real profile.

DEMO_PHONE (and DEMO_NAME) pick the profile. Every record is marked `sample`, so "remove the sample data" clears it.
  python scripts/demo_farm.py            add or refresh
  python scripts/demo_farm.py --remove   take everything out again
"""

import asyncio
import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

from app.config import Settings
from app.core.clock import today
from app.domain import crops, geo
from app.services import doctor, exchange
from app.services.container import Container, build_container
from app.services.life import bills, labels, trucks
from app.services.users import user_id_for
from app.store import Doc

PLACES = ("entries", "tasks", "alerts", "crops", "listings", "fields", "scans", "kept", "pools", "links", "offers")
# Quintals an acre gives, and a usual rate for one quintal.
GIVES = {
    "rice": (15, 2380), "wheat": (15, 2720), "onion": (92, 1650), "tomato": (150, 1480), "gram": (7.5, 5700),
    "soybean": (7, 4650), "cotton": (8, 7450), "maize": (24, 2260), "chilli": (13, 11800), "okra": (42, 2900),
    "potato": (100, 1240), "mustard": (8, 5950), "grapes": (92, 5200), "ragi": (9, 4250), "turmeric": (22, 13200),
    "sugarcane": (370, 340), "brinjal": (110, 1900), "groundnut": (9, 6300), "banana": (230, 1450),
}  # fmt: skip
# Rupees for one acre and the share of the season when it is paid.
COSTS = (
    ("machine", 1900, 0.0, "Ploughing and field levelling"), ("seed", 1650, 0.02, "Good seed from the block shop"),
    ("fertiliser", 1450, 0.06, "First bag of DAP and potash"), ("labour", 1800, 0.22, "Weeding by four workers"),
    ("fertiliser", 980, 0.35, "Urea, second dose"), ("water", 520, 0.45, "Pump electricity bill"),
    ("pesticide", 1150, 0.5, "Spray for leaf disease"), ("labour", 2900, 0.98, "Cutting and carrying"),
)  # fmt: skip
WORK = (
    (0.03, "Sowing finished in the whole field"), (0.12, "Filled the gaps where seed did not come up"),
    (0.25, "Weeding done, soil looks loose and good"), (0.4, "Gave water in the evening, about two hours"),
    (0.52, "Saw a few spots on the lower leaves, removed them"), (0.7, "Crop is standing well after the rain"),
    (0.88, "Stopped water, grain is getting hard"),
)  # fmt: skip
# name, village, district, state, spot, acres, language, watering, animals, past seasons, seasons now, disease seen
FARMERS = (
    ("Ramdas Patil", "Titwala", "Thane", "Maharashtra", 19.2961, 73.2032, 5.5, "mr-IN", "borewell", ["cow", "bullock"],
     (("rice", 190, 66, 5),), (("tomato", 62, 2), ("gram", 40, 3)), "tomato_leafcurl"),
    ("Sunita Bhoir", "Bhiwandi", "Thane", "Maharashtra", 19.2967, 73.0631, 3.2, "mr-IN", "canal", ["buffalo"],
     (("rice", 192, 62, 3),), (("onion", 34, 2), ("okra", 48, 1)), "onion_thrips"),
    ("Kisan Jadhav", "Murbad", "Thane", "Maharashtra", 19.2563, 73.3903, 7.4, "mr-IN", "well", ["cow", "goat"],
     (("rice", 188, 60, 6), ("ragi", 180, 68, 1)), (("wheat", 44, 4), ("gram", 38, 2)), "wheat_brown_rust"),
    ("Anusaya Gawde", "Karjat", "Raigad", "Maharashtra", 18.9107, 73.3236, 4.1, "mr-IN", "rain", ["goat", "hen"],
     (("rice", 195, 64, 4),), (("brinjal", 70, 1.5), ("onion", 30, 2)), "onion_purple_blotch"),
    ("Eknath Mhatre", "Panvel", "Raigad", "Maharashtra", 18.9894, 73.1175, 6, "mr-IN", "canal", ["buffalo"],
     (("rice", 189, 59, 6),), (("onion", 40, 3), ("wheat", 42, 2)), "onion_thrips"),
    ("Vandana Tare", "Wada", "Palghar", "Maharashtra", 19.6540, 73.1420, 8.3, "mr-IN", "well", ["cow"],
     (("rice", 186, 63, 8),), (("wheat", 46, 5), ("tomato", 58, 2)), "wheat_brown_rust"),
    ("Baban Shinde", "Shahapur", "Thane", "Maharashtra", 19.4500, 73.3300, 5.2, "mr-IN", "rain", ["bullock"],
     (("rice", 191, 61, 5),), (("tomato", 66, 2), ("okra", 44, 1)), "tomato_leafcurl"),
    ("Harish Vartak", "Vasai", "Palghar", "Maharashtra", 19.3919, 72.8397, 3.8, "mr-IN", "drip", ["hen"],
     (("rice", 187, 65, 2),), (("tomato", 55, 1.5), ("onion", 36, 1)), "tomato_fruit_borer"),
    ("Meena Gaikwad", "Niphad", "Nashik", "Maharashtra", 20.0785, 74.1093, 9.6, "mr-IN", "drip", ["cow"],
     (("onion", 330, 190, 4), ("soybean", 185, 82, 5)), (("grapes", 75, 4), ("onion", 32, 4)), "onion_purple_blotch"),
    ("Gurpreet Singh", "Nilokheri", "Karnal", "Haryana", 29.8370, 76.9320, 14, "pa-IN", "canal", ["buffalo", "cow"],
     (("rice", 185, 58, 14),), (("wheat", 46, 11), ("mustard", 62, 3)), "wheat_yellow_rust"),
    ("Lakshmamma Gowda", "Maddur", "Mandya", "Karnataka", 12.5846, 77.0447, 4.7, "kn-IN", "canal", ["cow", "sheep"],
     (("ragi", 190, 74, 2), ("rice", 200, 68, 2)), (("sugarcane", 160, 3), ("tomato", 50, 1)), "tomato_wilt"),
    ("Venkata Rao", "Tenali", "Guntur", "Andhra Pradesh", 16.2430, 80.6400, 11.5, "te-IN", "canal", ["buffalo"],
     (("rice", 180, 50, 7),), (("chilli", 118, 4), ("maize", 48, 6)), "chilli_thrips"),
)  # fmt: skip


class Seeder:
    def __init__(self, c: Container, user: Doc, *, demo: bool) -> None:
        self.c, self.user, self.demo, self.count = c, user, demo, 0

    async def put(self, place: str, key: str, doc: Doc, day: date | None = None) -> Doc:
        self.count += 1
        made = {"created_at": f"{day.isoformat()}T09:20:00+05:30"} if day else {}
        base = {"id": f"dmo_{self.user['id']}_{key}", "user_id": self.user["id"], "sample": True}
        return await self.c.store.put(place, {**base, **made, **doc, **({"demo": True} if self.demo else {})})

    async def kept(self, kind: str, key: str, value: Doc) -> None:
        name = f"kpt_{self.user['id']}_{kind}_{key}"
        at = f"{value.get('day') or today().isoformat()}T09:20:00+05:30"
        await self.put("kept", name, {"id": name, "kind": kind, "key": key, "value": value, "at": at})

    async def season(self, crop: str, start: int, end: int | None, acres: float, field: str | None = None) -> None:
        """One crop with its costs, its diary, and its sale when it is over."""
        sown, length = today() - timedelta(days=start), crops.BY_ID[crop]["days"]
        key = f"{crop}{sown.year}{'a' if end is None else 'b'}"
        over = end is not None
        long = start - end if over else length
        doc = {"status": "harvested" if over else "growing", "crop": crop, "sown": sown.isoformat(), "acres": acres, "field_id": field}  # fmt: skip
        if over:
            doc["finished"] = (sown + timedelta(days=long)).isoformat()
        season = await self.put("crops", f"crp_{key}", doc, sown)

        async def entry(name: str, day: date, **data: object) -> None:
            if day <= today():
                blank = {"status": "saved", "amount": None, "category": "", "crop": crop, "text": "", "qty": None, "unit": ""}  # fmt: skip
                await self.put("entries", f"ent_{key}_{name}", {**blank, "day": day.isoformat(), **data}, day)

        for i, (category, amount, share, text) in enumerate(COSTS):
            paid = round(amount * acres * (0.93 + (i * 7 + len(crop)) % 5 * 0.04) / 10) * 10
            await entry(f"c{i}", sown + timedelta(days=round(long * share)), kind="expense", amount=paid, category=category, text=text)  # fmt: skip
        for i, (share, text) in enumerate(WORK):
            await entry(f"w{i}", sown + timedelta(days=round(long * share)), kind="work", text=text)
        if over:
            qty, rate = GIVES[crop]
            got, cut = round(qty * acres), sown + timedelta(days=long)
            await entry("h", cut, kind="harvest", qty=got, unit="quintal", text=f"{crops.label(crop, 'en-IN')} cut and stored")  # fmt: skip
            for i, (part, change, wait) in enumerate(((0.55, 0.97, 4), (0.3, 1.05, 19))):
                sold = round(got * part)
                await entry(f"s{i}", cut + timedelta(days=wait), kind="income", category="sale", qty=sold, unit="quintal", amount=round(sold * rate * change / 10) * 10, text="Sold in the mandi")  # fmt: skip
                await entry(f"t{i}", cut + timedelta(days=wait), kind="expense", category="transport", amount=round(sold * 42 / 10) * 10, text="Tempo to the mandi")  # fmt: skip
            return
        begin, soon = sown, 0
        for stage in crops.BY_ID[crop]["stages"]:
            for i, work in enumerate(stage["work"][:3]):
                day = begin + timedelta(days=i * max(1, stage["days"] // 3))
                if today() <= day and soon < 9:
                    soon += 1
                    await self.put("tasks", f"tsk_{key}_{soon}", {"status": "open", "title": work, "day": day.isoformat(), "time": "07:00", "repeat": "", "crop": crop, "crop_id": season["id"], "plan": True})  # fmt: skip
            begin += timedelta(days=stage["days"])

    async def field(self, name: str, acres: float) -> str:
        lat, lon = self.user["lat"], self.user["lon"]
        side = (acres * 4046.86) ** 0.5 / 111_320 / 2
        points = [{"lat": round(lat + a * side, 6), "lon": round(lon + b * side * 1.06, 6)} for a, b in ((1, -1), (0.92, 1), (-1, 0.95), (-0.9, -1.04))]  # fmt: skip
        place = {key: self.user[key] for key in ("village", "district", "state")}
        made = await self.put("fields", "fld_1", {"status": "active", "name": name, "points": points, "lat": lat, "lon": lon, "acres": acres, "place": place, "soil": None, "height": None})  # fmt: skip
        return made["id"]


async def farmer(c: Container, at: int, row: tuple) -> tuple[Doc, int]:
    name, village, district, state, lat, lon, acres, language, watering, animals, past, now, illness = row
    uid = f"dmo_usr_{at + 1:02d}"
    grown = list(dict.fromkeys([*(one[0] for one in now), *(one[0] for one in past)]))
    user = await c.store.put("users", {
        "id": uid, "user_id": uid, "role": "farmer", "status": "active", "demo": True, "onboarded": True, "toured": True,
        "name": name, "village": village, "district": district, "state": state, "lat": lat, "lon": lon, "land_acres": acres,
        "language": language, "irrigation": watering, "livestock": ", ".join(animals), "crops": grown, "alerts_on": False,
    })  # fmt: skip
    seed = Seeder(c, user, demo=True)
    field = await seed.field("Home field", acres)
    for crop, start, end, size in past:
        await seed.season(crop, start, end, size, field)
    for crop, start, size in now:
        await seed.season(crop, start, None, size, field)
    care, crop = doctor.BY_ID[illness], illness.split("_")[0]
    seen = today() - timedelta(days=1 + at * 5 % 13)
    await seed.put("scans", "scn_1", {"status": "saved", "crop": crop, "problem": care["name"], "care_id": illness, "healthy": False, "sure": 0.86, "lat": round(lat, 1), "lon": round(lon, 1), "district": district}, seen)  # fmt: skip
    quote = next(iter(c.market.quotes(grown[0], near=(lat, lon), limit=1)), None)
    price = round((quote or {"modal": GIVES[grown[0]][1]})["modal"] / 10) * 10
    wares = (
        {"kind": "sell", "item": grown[0], "qty": 12 + at * 3, "unit": "quintal", "price": price, "note": "Clean and dry"},
        [
            {"kind": "barter", "item": "Cow dung manure", "qty": 2, "unit": "trolley", "want": "wheat straw", "note": ""},
            {"kind": "rent", "item": "Power sprayer", "qty": 1, "unit": "day", "price": 250, "note": "Battery, 16 litre"},
            {"kind": "sell", "item": "Onion seedlings", "qty": 40, "unit": "bundle", "price": 35, "note": "45 days old"},
            {"kind": "buy", "item": "Neem cake", "qty": 5, "unit": "bag", "price": 900, "note": ""},
        ][at % 4],
    )  # fmt: skip
    for i, ware in enumerate(wares):
        crop_id = crops.resolve(ware["item"])
        extra = {"want": ware.get("want", ""), "per": exchange.unit_of(ware), "price": ware.get("price")}
        if ware.get("want"):
            extra["want_key"] = exchange.item_key(ware["want"])
        await seed.put("listings", f"lst_{i}", {"status": "open", "farmer": name, "village": village, "district": district, "state": state, "lat": lat, "lon": lon, "crop": crop_id, "key": exchange.item_key(ware["item"]), "day": today().isoformat(), **ware, **extra})  # fmt: skip
    return user, seed.count


async def pool(c: Container, owner: Doc, crop: str, wait: int, loads: list[tuple[Doc, float]]) -> None:
    quote = trucks.goal(c.market, owner, crop)
    if not quote:
        return
    members = [trucks._member(user, qty) for user, qty in loads]
    await Seeder(c, owner, demo=True).put("pools", f"pol_{crop}", {"status": "open", "crop": crop, "mandi": quote["name"], "price": quote["modal"], "km": round(quote.get("km") or 40), "day": (today() + timedelta(days=wait)).isoformat(), "lat": owner["lat"], "lon": owner["lon"], "members": members})  # fmt: skip


async def owner(c: Container, phone: str, name: str, others: list[Doc]) -> int:
    user = await c.store.get("users", user_id_for(phone))
    if not user:
        raise SystemExit("this phone has not signed in yet")
    rows = {place: await c.store.find(place, user_id=user["id"], limit=1000) for place in PLACES}
    _backup({"user": user, **rows})
    grown = ["onion", "wheat", "tomato", "rice", "ragi"]
    filled = {"name": user.get("name") or name, "crops": list(dict.fromkeys([*grown, *(user.get("crops") or [])])), "irrigation": user.get("irrigation") or "borewell", "livestock": user.get("livestock") or "cow, hen", "equipment": user.get("equipment") or "pump, sprayer"}  # fmt: skip
    user = await c.store.put("users", {**user, **{key: value for key, value in filled.items() if value}})
    seed = Seeder(c, user, demo=False)
    fields = await c.store.find("fields", user_id=user["id"], limit=5)
    field = fields[0]["id"] if fields else None
    for season in (("onion", 395, 238, 3), ("rice", 194, 62, 4.5), ("ragi", 188, 70, 2), ("onion", 33, None, 3), ("wheat", 46, None, 2.5), ("tomato", 64, None, 1.5)):  # fmt: skip
        await seed.season(*season, field)
    here = (user["lat"], user["lon"])
    for crop, up in (("onion", 1.12), ("tomato", 1.15)):
        quote = next(iter(c.market.quotes(crop, near=here, limit=1)), None)
        aim = round((quote or {"modal": GIVES[crop][1]})["modal"] * up / 10) * 10
        await seed.put("alerts", f"alt_{crop}", {"status": "active", "crop": crop, "direction": "above", "price": aim})
    for key, value in {
        "dmo1": {"who": "Seed shop", "amount": 6200, "way": "give", "due": (today() + timedelta(days=12)).isoformat(), "note": "Onion seed and DAP"},
        "dmo2": {"who": "Mahesh trader", "amount": 14500, "way": "get", "due": (today() + timedelta(days=5)).isoformat(), "note": "Rest of the rice money", "paid": [{"amount": 5000, "day": (today() - timedelta(days=9)).isoformat()}]},
    }.items():  # fmt: skip
        await seed.kept("dues", key, value)
    for category, limit in (("fertiliser", 24000), ("labour", 60000), ("seed", 18000)):
        await seed.kept("budget", category, {"limit": limit})
    for crop, qty in (("rice", 10), ("ragi", 3)):
        await seed.kept("mk_stock", crop, {"qty": qty})
    for days, paper in (
        (58, {"crop": "rice", "mandi": "Kalyan", "trader": "Shree Ganesh Traders", "quantity": 37, "rate": 2310, "paid": 79940, "cuts": [{"name": "commission", "amount": 3420}, {"name": "loading", "amount": 1110}, {"name": "weighing", "amount": 400}]}),
        (43, {"crop": "rice", "mandi": "Kalyan", "trader": "Shree Ganesh Traders", "quantity": 20, "rate": 2500, "paid": 46150, "cuts": [{"name": "commission", "amount": 2000}, {"name": "loading", "amount": 600}]}),
    ):  # fmt: skip
        day = (today() - timedelta(days=days)).isoformat()
        found = bills.check(c.market, {**paper, "day": day}, here, user.get("state") or "")
        await seed.kept("bills", f"dmo{days}", {**found, "day": day, "seen": ""})
    this = today()
    for key, label in {
        "dmo1": {"kind": "pesticide", "name": "Mancozeb 75 WP", "maker": "Sample label", "active": ["Mancozeb"], "batch": "MZ2607", "made": f"{this.year}-06", "expiry": f"{this.year + 2}-05", "licence": "CIR-0421", "triangle": "blue", "crops": ["onion", "tomato", "potato"], "dose": "600", "dose_unit": "g", "dose_per": "acre", "wait_days": 10},
        "dmo2": {"kind": "pesticide", "name": "Endosulfan 35 EC", "maker": "Sample label", "active": ["Endosulfan"], "batch": "", "made": f"{this.year - 3}-02", "expiry": f"{this.year - 1}-01", "licence": "", "triangle": "red", "crops": ["cotton"], "dose": "400", "dose_unit": "ml", "dose_per": "acre", "wait_days": 21},
    }.items():  # fmt: skip
        await seed.kept("labels", key, {**labels.check(label, grown), "day": (this - timedelta(days=int(key[-1]) * 6)).isoformat()})  # fmt: skip
    back = this - timedelta(days=74)
    await seed.kept("claims", "dmo1", {"crop": "ragi", "cause": "cloudburst", "at": f"{back.isoformat()}T17:40:00+05:30", "share": 35, "acres": 2, "photos": {}, "status": "sent", "note": ""})  # fmt: skip
    if fields:
        await seed.kept("walks", "dmo1", _walk(fields[0], this - timedelta(days=6)))
    for lesson in ("onion_water", "onion_food", "tomato_water"):
        await seed.kept("school", lesson, {"score": 2, "total": 2, "badge": True})
    helped, helper = others[0], others[4]
    link = {"status": "joined", "code": "", "until": this.isoformat(), "joined": this.isoformat(), "demo": True}
    await seed.put("links", "lnk_1", {**link, "member_id": helper["id"], "name": "Eknath", "relation": "helper", "sees": ["work", "crops"], "farmer": user.get("name") or ""})  # fmt: skip
    await Seeder(c, helped, demo=True).put("links", "lnk_1", {**link, "member_id": user["id"], "name": user.get("name") or "", "relation": "helper", "sees": ["work", "crops", "money", "land"], "farmer": helped["name"]})  # fmt: skip
    me = (user, 14)
    await pool(c, others[4], "onion", 3, [(others[4], 22), (others[1], 11), (others[3], 9), me])
    return seed.count


def _backup(rows: Doc) -> None:
    """What the profile held before the first run."""
    path = Path(os.environ["DEMO_BACKUP"])
    if not path.exists():
        path.write_text(json.dumps(rows, ensure_ascii=False, default=str))


def _walk(field: Doc, day: date) -> Doc:
    lat, lon = (sum(p[key] for p in field["points"]) / len(field["points"]) for key in ("lat", "lon"))
    seen = (("good", "Onion rows look even", 3, -4), ("dry", "Soil is dry near the road side", -5, 3), ("pest", "Small thrips in the inner leaves", 1, 5), ("weed", "Grass along the drain", -3, -5))  # fmt: skip
    pins = [{"id": f"dmo{i}", "kind": kind, "text": text, "lat": round(lat + a * 9e-5, 6), "lon": round(lon + b * 9e-5, 6), "at": f"{day.isoformat()}T07:{12 + i * 6}:00+05:30"} for i, (kind, text, a, b) in enumerate(seen)]  # fmt: skip
    return {"began": f"{day.isoformat()}T07:10:00+05:30", "ended": f"{day.isoformat()}T07:38:00+05:30", "crop": "onion", "pins": pins, "track": [], "tasks": ["dmo", "dmo"]}  # fmt: skip


async def remove(c: Container) -> int:
    gone = 0
    owners = [f"dmo_usr_{at + 1:02d}" for at in range(len(FARMERS))]
    if phone := os.environ.get("DEMO_PHONE"):
        owners.append(user_id_for(phone))
    for uid in owners:
        for place in PLACES:
            for row in await c.store.find(place, user_id=uid, limit=1000):
                if row.get("sample"):
                    await c.store.delete(place, row["id"])
                    gone += 1
        if uid.startswith("dmo_"):
            await c.store.delete("users", uid)
    return gone


async def main() -> None:
    c = build_container(Settings())
    await c.store.open()
    try:
        if "--remove" in sys.argv:
            print("removed", await remove(c))
            return
        await c.market.refresh()
        made = await asyncio.gather(*(farmer(c, at, row) for at, row in enumerate(FARMERS)))
        others = [user for user, _ in made]
        await pool(c, others[0], "tomato", 2, [(others[0], 16), (others[6], 12), (others[7], 7)])
        await pool(c, others[2], "wheat", 5, [(others[2], 38), (others[5], 26)])
        total = sum(count for _, count in made)
        if phone := os.environ.get("DEMO_PHONE"):
            total += await owner(c, phone, os.environ.get("DEMO_NAME", ""), others)
        spread = [round(geo.distance_km((19.17, 72.93), (row["lat"], row["lon"]))) for row in others]
        print("farmers", len(others), "records", total, "km", spread)
    finally:
        await c.store.close()


if __name__ == "__main__":
    asyncio.run(main())

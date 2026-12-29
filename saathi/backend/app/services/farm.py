"""Everything a farmer keeps: fields, running crops, tasks, diary and money."""

import asyncio
from collections import defaultdict
from datetime import date, timedelta

from app.core.clock import now, today
from app.core.ids import new_id
from app.domain import crops, geo
from app.store import Doc, DocumentStore

KINDS = ("expense", "income", "work", "harvest", "note")


async def snapshot(store: DocumentStore, user: Doc) -> Doc:
    uid = user["id"]
    fields, growing, tasks, entries, alerts, kept = await asyncio.gather(
        store.find("fields", user_id=uid, limit=20),
        store.find("crops", user_id=uid, status="growing", limit=20),
        store.find("tasks", user_id=uid, status="open", limit=200),
        store.find("entries", user_id=uid, limit=300),
        store.find("alerts", user_id=uid, status="active", limit=30),
        store.find("kept", user_id=uid, limit=500),
    )
    return {
        "fields": fields,
        "crops": [with_progress(crop) for crop in growing if crop["crop"] in crops.BY_ID],
        "tasks": sorted(tasks, key=lambda task: (task["day"], task.get("time") or "99")),
        "entries": sorted(entries, key=lambda entry: (entry["day"], entry.get("created_at", "")), reverse=True),
        "alerts": alerts,
        "kept": kept,
    }


def with_progress(crop: Doc) -> Doc:
    return {**crop, **crops.progress(crop["crop"], date.fromisoformat(crop["sown"]), today())}


async def add_field(store: DocumentStore, user: Doc, name: str, points: list[Doc], survey: Doc) -> Doc:
    field = {
        "id": new_id("fld"), "user_id": user["id"], "status": "active", "name": name, "points": points,
        **{key: survey.get(key) for key in ("lat", "lon", "acres", "place", "soil", "height")},
    }  # fmt: skip
    return await store.put("fields", field)


async def start_crop(
    store: DocumentStore, user: Doc, crop: str, sown: date, acres: float | None, field_id: str | None
) -> tuple[Doc, list[Doc]]:
    doc = await store.put(
        "crops",
        {
            "id": new_id("crp"), "user_id": user["id"], "status": "growing", "crop": crop, "sown": sown.isoformat(),
            "acres": acres or user.get("land_acres") or 1, "field_id": field_id,
        },
    )  # fmt: skip
    tasks = []
    begin = sown
    for stage in crops.BY_ID[crop]["stages"]:
        for index, work in enumerate(stage["work"][:3]):
            day = begin + timedelta(days=index * max(1, stage["days"] // 3))
            if day >= today():
                tasks.append(await add_task(store, user, work, day, "07:00", crop=crop, crop_id=doc["id"], plan=True))
        begin += timedelta(days=stage["days"])
    return with_progress(doc), tasks


async def add_task(
    store: DocumentStore, user: Doc, title: str, day: date, at: str | None = None, *, repeat: str = "",
    crop: str | None = None, crop_id: str | None = None, plan: bool = False,
) -> Doc:  # fmt: skip
    return await store.put(
        "tasks",
        {
            "id": new_id("tsk"), "user_id": user["id"], "status": "open", "title": title.strip()[:120],
            "day": day.isoformat(), "time": at, "repeat": repeat, "crop": crop, "crop_id": crop_id, "plan": plan,
        },
    )  # fmt: skip


async def finish_task(store: DocumentStore, user: Doc, task: Doc) -> Doc:
    steps = {"daily": 1, "weekly": 7, "monthly": 30}
    if task.get("repeat") in steps:
        following = max(date.fromisoformat(task["day"]), today()) + timedelta(days=steps[task["repeat"]])
        await store.put("tasks", {**task, "day": following.isoformat()})
    else:
        await store.put("tasks", {**task, "status": "done", "done_at": now().isoformat()})
    note = {"kind": "work", "text": task["title"], "crop": task.get("crop")}
    return await add_entry(store, user, **note)


async def add_entry(
    store: DocumentStore, user: Doc, kind: str, *, amount: float | None = None, category: str = "",
    crop: str | None = None, text: str = "", day: date | None = None, qty: float | None = None, unit: str = "",
) -> Doc:  # fmt: skip
    return await store.put(
        "entries",
        {
            "id": new_id("ent"), "user_id": user["id"], "status": "saved", "kind": kind, "amount": amount,
            "category": category, "crop": crop, "text": text.strip()[:400], "day": (day or today()).isoformat(),
            "qty": qty, "unit": unit,
        },
    )  # fmt: skip


def dues(kept: list[Doc]) -> list[Doc]:
    """Open udhaar with what is left after every payment."""
    rows = []
    for due in (row["value"] for row in kept if row["kind"] == "dues"):
        left = due["amount"] - sum(part["amount"] for part in due.get("paid") or [])
        if not due.get("done") and left > 0:
            rows.append({"who": due["who"], "left": left, "get": due.get("way") == "get"})
    return rows


def ledger(entries: list[Doc], *, days: int = 365, crop: str | None = None, category: str | None = None) -> Doc:
    since = (today() - timedelta(days=days)).isoformat()
    rows = [e for e in entries if e.get("amount") and e["day"] >= since and (not crop or e.get("crop") == crop)]
    if category:
        rows = [e for e in rows if e["kind"] != "income" and (e.get("category") or "other") == category]
    spent: dict[str, float] = defaultdict(float)
    months: dict[str, Doc] = {}
    per_crop: dict[str, Doc] = {}
    for row in rows:
        side = "income" if row["kind"] == "income" else "expense"
        if side == "expense":
            spent[row.get("category") or "other"] += row["amount"]
        month = months.setdefault(row["day"][:7], {"month": row["day"][:7], "income": 0, "expense": 0})
        month[side] += row["amount"]
        if row.get("crop"):
            total = per_crop.setdefault(row["crop"], {"crop": row["crop"], "income": 0, "expense": 0})
            total[side] += row["amount"]
    income = sum(row["amount"] for row in rows if row["kind"] == "income")
    expense = sum(spent.values())
    return {
        "income": round(income),
        "expense": round(expense),
        "profit": round(income - expense),
        "categories": [{"name": k, "amount": round(v)} for k, v in sorted(spent.items(), key=lambda kv: -kv[1])],
        "months": [months[key] for key in sorted(months)][-12:],
        "crops": sorted(per_crop.values(), key=lambda c: -(c["income"] + c["expense"])),
        "count": len(rows),
    }


def fertiliser(crop: str, acres: float) -> Doc:
    """Turn the recommended N-P-K per acre into bags of DAP, urea and MOP."""
    n, p, k = crops.BY_ID[crop]["npk_kg_acre"]
    dap = p / 0.46
    urea = max(0.0, (n - dap * 0.18) / 0.46)
    mop = k / 0.60
    items = [("DAP", dap, 50, 1350), ("Urea", urea, 45, 266.5), ("MOP", mop, 50, None)]
    return {
        "crop": crop,
        "acres": acres,
        "npk": [round(value * acres, 1) for value in (n, p, k)],
        "items": [
            {
                "name": name, "kg": round(kg * acres, 1), "bags": round(kg * acres / bag, 1), "bag_kg": bag,
                "cost": round(kg * acres / bag * price) if price else None,
            }
            for name, kg, bag, price in items
        ],
        "source": crops.BY_ID[crop].get("source"),
    }  # fmt: skip


def loan(amount: float, rate: float, months: int) -> Doc:
    monthly = rate / 1200
    emi = amount / months if not monthly else amount * monthly / (1 - (1 + monthly) ** -months)
    return {
        "amount": amount, "rate": rate, "months": months, "emi": round(emi), "total": round(emi * months),
        "interest": round(emi * months - amount),
    }  # fmt: skip


def season_fit(crop: Doc, month: int) -> bool:
    return any(month in season["sow"] or (month % 12) + 1 in season["sow"] for season in crop["seasons"])


def what_to_grow(price_of: dict[str, float], acres: float, soil: Doc | None) -> list[Doc]:
    """Rank crops that can be sown now by price x middle yield less usual cost."""
    month = today().month
    ph = (soil or {}).get("ph")
    rows = []
    for crop in crops.CROPS:
        price = price_of.get(crop["id"])
        if not price or not season_fit(crop, month) or crop["days"] > 365:
            continue
        low, high = crop["yield_q_acre"]
        middle = (low + high) / 2
        rows.append(
            {
                "crop": crop["id"], "price": price, "yield": middle, "days": crop["days"],
                "cost": round(crop["cost_acre"] * acres), "income": round(price * middle * acres),
                "profit": round((price * middle - crop["cost_acre"]) * acres),
                "low": round((price * 0.8 * low - crop["cost_acre"]) * acres),
                "water": crop["water_mm"],
                "soil_ok": ph is None or crop["ph"][0] - 0.3 <= ph <= crop["ph"][1] + 0.3,
            }
        )  # fmt: skip
    return sorted(rows, key=lambda row: (-row["soil_ok"], -row["profit"]))[:8]


def points_of(raw: list[Doc]) -> list[tuple[float, float]]:
    points = [(float(point["lat"]), float(point["lon"])) for point in raw]
    if not 3 <= len(points) <= 60 or any(not (6 < lat < 38 and 67 < lon < 98) for lat, lon in points):
        raise ValueError("Mark at least three corners inside India")
    if not 20 <= geo.area_m2(points) <= 4_000_000:
        raise ValueError("The marked land is too small or too large")
    return points

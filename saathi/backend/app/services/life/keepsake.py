"""Small photos kept for walks, claims and the season story, and the saved things of these pages."""

import base64
from datetime import date, timedelta

import httpx

from app.core.clock import iso_now, today
from app.core.http import client
from app.core.ids import new_id
from app.domain import crops
from app.services import farm
from app.store import Doc, DocumentStore

MOST, HEAVIEST = 80, 160_000
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
PINS = ("sick", "pest", "dry", "wet", "weed", "broken", "good", "note")


def kept_id(user: Doc, kind: str, key: str) -> str:
    return f"kpt_{user['id']}_{kind}_{key}"


async def put(store: DocumentStore, user: Doc, kind: str, key: str, value: Doc) -> Doc:
    await store.put(
        "kept",
        {
            "id": kept_id(user, kind, key),
            "user_id": user["id"],
            "kind": kind,
            "key": key,
            "value": value,
            "at": iso_now(),
        },
    )
    return {**value, "key": key}


async def one(store: DocumentStore, user: Doc, kind: str, key: str) -> Doc | None:
    row = await store.get("kept", kept_id(user, kind, key))
    return row["value"] if row else None


async def every(store: DocumentStore, user: Doc, kind: str) -> list[Doc]:
    rows = [row for row in await store.find("kept", user_id=user["id"], limit=500) if row["kind"] == kind]
    return [
        {**row["value"], "key": row["key"], "kept_at": row.get("at")}
        for row in sorted(rows, key=lambda row: row.get("at") or "", reverse=True)
    ]


async def add_photo(
    store: DocumentStore, user: Doc, image: bytes, about: str, lat: float | None, lon: float | None
) -> Doc:
    if len(image) > HEAVIEST:
        raise ValueError("the photo is too large")
    rows = await store.find("photos", user_id=user["id"], limit=200)
    spare = [row for row in rows if row.get("about") != "claim"]
    for old in sorted(spare, key=lambda row: row["at"])[: max(0, len(rows) - MOST + 1)]:
        await store.delete("photos", old["id"])
    photo = {
        "id": new_id("pho"),
        "user_id": user["id"],
        "status": "kept",
        "about": about,
        "at": iso_now(),
        "lat": lat,
        "lon": lon,
        "data": base64.b64encode(image).decode(),
    }
    return await store.put("photos", photo)


async def finish_walk(store: DocumentStore, user: Doc, walk: Doc, title: str, names: dict[str, str]) -> Doc:
    """Turns a walk into one diary note and one task for every place that needs work."""
    pins = walk.get("pins") or []
    text = "; ".join(f"{names[pin['kind']]}: {pin['text']}" if pin.get("text") else names[pin["kind"]] for pin in pins)
    entry = await farm.add_entry(store, user, "note", text=f"{title}. {text}"[:400], crop=walk.get("crop"))
    tasks = []
    for pin in pins:
        if pin["kind"] in ("good", "note"):
            continue
        what = f"{names[pin['kind']]}: {pin['text']}" if pin.get("text") else names[pin["kind"]]
        tasks.append(
            await farm.add_task(store, user, what, today() + timedelta(days=1), "07:00", crop=walk.get("crop"))
        )
    done = {**walk, "ended": iso_now(), "entry": entry["id"], "tasks": [task["id"] for task in tasks]}
    return {
        "walk": await put(store, user, "walks", new_id("wlk")[-8:].replace("-", "x"), done),
        "entry": entry,
        "tasks": tasks,
    }


async def rainfall(lat: float, lon: float, start: date, end: date) -> Doc | None:
    """Rain and warmth over a season from the ERA5 archive, which runs about five days behind."""
    last = min(end, today() - timedelta(days=6))
    if last <= start:
        return None
    query = {
        "latitude": round(lat, 2),
        "longitude": round(lon, 2),
        "start_date": start.isoformat(),
        "end_date": last.isoformat(),
        "daily": "precipitation_sum,temperature_2m_max",
        "timezone": "Asia/Kolkata",
    }
    try:
        response = await client().get(ARCHIVE, params=query, timeout=8)
        response.raise_for_status()
        days = response.json()["daily"]
    except (httpx.HTTPError, ValueError, KeyError):
        return None
    rain = [value or 0 for value in days["precipitation_sum"]]
    heat = [value for value in days["temperature_2m_max"] if value is not None]
    return {
        "rain": round(sum(rain)),
        "wet": sum(value >= 2.5 for value in rain),
        "hottest": round(max(heat)) if heat else None,
        "source": {"name": "Open-Meteo, ERA5", "url": "https://open-meteo.com/en/docs/historical-weather-api"},
    }


async def story(store: DocumentStore, user: Doc, crop_id: str = "") -> Doc | None:
    """One season in facts: dates, work done, photos, rain, money. The film is drawn on the phone."""
    rows = [row for row in await store.find("crops", user_id=user["id"], limit=60) if row["crop"] in crops.BY_ID]
    rows.sort(key=lambda row: (row["status"] == "harvested", row["sown"]), reverse=True)
    chosen = next((row for row in rows if row["id"] == crop_id), rows[0] if rows else None)
    if not chosen:
        return None
    crop = farm.with_progress(chosen)
    start = date.fromisoformat(crop["sown"])
    end = date.fromisoformat(crop.get("finished") or min(crop["harvest"], today().isoformat()))
    entries = [
        row
        for row in await store.find("entries", user_id=user["id"], limit=500)
        if row.get("crop") == crop["crop"]
        and (start - timedelta(days=20)).isoformat() <= row["day"] <= (end + timedelta(days=45)).isoformat()
    ]
    photos = [
        row
        for row in await store.find("photos", user_id=user["id"], limit=200)
        if start.isoformat() <= row["at"][:10] <= (end + timedelta(days=10)).isoformat()
    ]
    money = farm.ledger(entries, days=3650)
    cut = [row for row in entries if row["kind"] == "harvest" and row.get("qty")]
    return {
        "id": crop["id"],
        "crop": crop["crop"],
        "sown": crop["sown"],
        "ended": end.isoformat(),
        "acres": crop.get("acres"),
        "days": max(1, (end - start).days),
        "over": crop["status"] == "harvested",
        "percent": 100 if crop["status"] == "harvested" else crop["percent"],
        "stages": [stage["name"] for stage in crop["stages"]],
        "works": [
            {"day": row["day"], "text": row["text"]}
            for row in sorted(entries, key=lambda row: row["day"])
            if row["kind"] == "work" and row.get("text")
        ][:12],
        "photos": [row["id"] for row in sorted(photos, key=lambda row: row["at"])][-6:],
        "income": money["income"],
        "expense": money["expense"],
        "profit": money["profit"],
        "harvest": {"qty": round(sum(row["qty"] for row in cut), 1), "unit": cut[0].get("unit") or "quintal"}
        if cut
        else None,
        "sky": await rainfall(user["lat"], user["lon"], start, end) if user.get("lat") else None,
        "others": [
            {"id": row["id"], "crop": row["crop"], "sown": row["sown"], "over": row["status"] == "harvested"}
            for row in rows[:8]
        ],
    }

"""Small photos kept for walks, claims and the season story, and the saved things of these pages."""

import base64
from datetime import date, timedelta

import httpx

from app.core.clock import iso_now, today
from app.core.http import client
from app.core.ids import new_id
from app.store import Doc, DocumentStore

MOST, HEAVIEST = 80, 160_000
ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"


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

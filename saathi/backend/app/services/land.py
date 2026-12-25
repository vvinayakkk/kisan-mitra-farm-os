"""Reads a farm boundary: size, place, soil, height map and what lies nearby."""

import asyncio
import time

import httpx

from app.core.http import client
from app.domain import geo
from app.services import weather
from app.services.market import Market
from app.store import Doc

AGENT = {"User-Agent": "KisanMitra/1.0 (farm assistant)"}
GRID = 9
SOIL = ("phh2o", "clay", "sand", "soc", "nitrogen")
_places: dict[tuple[float, float], Doc] = {}


async def place(lat: float, lon: float) -> Doc:
    key = (round(lat, 3), round(lon, 3))
    if key in _places:
        return _places[key]
    query = {"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 14, "accept-language": "en"}
    try:
        response = await client().get(
            "https://nominatim.openstreetmap.org/reverse", params=query, headers=AGENT, timeout=5
        )
        address = response.json().get("address") or {}
    except (httpx.HTTPError, ValueError):
        return {}
    found = {
        "village": next((address[k] for k in ("village", "hamlet", "suburb", "town", "city") if address.get(k)), ""),
        "taluka": address.get("county") or address.get("municipality") or "",
        "district": (address.get("state_district") or address.get("county") or "").replace(" District", ""),
        "state": address.get("state", ""),
        "postcode": address.get("postcode", ""),
    }
    _places[key] = found
    return found


async def find(name: str) -> Doc | None:
    """A village or town by name. Known towns answer at once; villages come from OpenStreetMap."""
    known = geo.town(name)
    if known:
        return {"name": known[0], "lat": known[1], "lon": known[2]}
    query = {"q": name, "countrycodes": "in", "format": "jsonv2", "limit": 1, "accept-language": "en"}
    try:
        response = await client().get(
            "https://nominatim.openstreetmap.org/search", params=query, headers=AGENT, timeout=5
        )
        rows = response.json()
    except (httpx.HTTPError, ValueError):
        return None
    if not rows:
        return None
    return {"name": rows[0]["display_name"].split(",")[0], "lat": float(rows[0]["lat"]), "lon": float(rows[0]["lon"])}


async def heights(points: list[tuple[float, float]]) -> list[float]:
    query = {
        "latitude": ",".join(f"{lat:.5f}" for lat, _ in points),
        "longitude": ",".join(f"{lon:.5f}" for _, lon in points),
    }
    try:
        response = await client().get("https://api.open-meteo.com/v1/elevation", params=query, timeout=5)
        values = response.json().get("elevation") or []
        return [float(value) for value in values]
    except (httpx.HTTPError, ValueError, TypeError):
        return []


_soils: dict[tuple[float, float], Doc] = {}
_asking: dict[tuple[float, float], asyncio.Task] = {}


def _cell(lat: float, lon: float) -> tuple[float, float]:
    return round(lat, 2), round(lon, 2)


def known_soil(lat: float, lon: float) -> Doc | None:
    return _soils.get(_cell(lat, lon))


async def soil(lat: float, lon: float, wait: float = 1.6) -> Doc | None:
    """The soil map can be slow, so give it a short time; a late answer is kept for the next request."""
    key = _cell(lat, lon)
    if key in _soils:
        return _soils[key]
    task = _asking.get(key)
    if not task:
        task = _asking[key] = asyncio.create_task(_ask_soil(*key))
        task.add_done_callback(lambda _: _asking.pop(key, None))
    try:
        return await asyncio.wait_for(asyncio.shield(task), wait)
    except TimeoutError:
        return None


async def warm(lat: float, lon: float) -> None:
    """Fetch the slow parts while the farmer is still marking corners."""
    await asyncio.gather(place(lat, lon), soil(lat, lon, 9), weather.forecast(lat, lon))


async def _ask_soil(lat: float, lon: float) -> Doc | None:
    query = [("lat", lat), ("lon", lon), ("depth", "0-5cm"), ("depth", "5-15cm"), ("value", "mean")]
    query += [("property", name) for name in SOIL]
    try:
        response = await client().get("https://rest.isric.org/soilgrids/v2.0/properties/query", params=query, timeout=8)
        layers = response.json()["properties"]["layers"]
    except (httpx.HTTPError, ValueError, KeyError):
        return None
    values = {}
    for layer in layers:
        means = [depth["values"].get("mean") for depth in layer["depths"]]
        means = [mean for mean in means if mean is not None]
        if means:
            values[layer["name"]] = round(sum(means) / len(means) / layer["unit_measure"]["d_factor"], 2)
    if "clay" not in values:
        return None
    found = {
        "ph": values.get("phh2o"),
        "clay": values.get("clay"),
        "sand": values.get("sand"),
        "carbon": round(values["soc"] / 10, 2) if "soc" in values else None,
        "nitrogen": values.get("nitrogen"),
        "texture": texture(values.get("clay", 0), values.get("sand", 0)),
        "source": {"name": "ISRIC SoilGrids 250 m map estimate", "url": "https://soilgrids.org/"},
    }
    if len(_soils) > 5000:
        _soils.clear()
    _soils[(lat, lon)] = found
    return found


def texture(clay: float, sand: float) -> str:
    if clay >= 40:
        return "clay"
    if clay >= 27:
        return "sandy_clay_loam" if sand >= 45 else "clay_loam"
    if sand >= 70:
        return "sandy"
    return "sandy_loam" if sand >= 50 else "loam"


async def survey(market: Market, points: list[tuple[float, float]]) -> Doc:
    began = time.perf_counter()
    lat = sum(point[0] for point in points) / len(points)
    lon = sum(point[1] for point in points) / len(points)
    south, north = min(p[0] for p in points), max(p[0] for p in points)
    west, east = min(p[1] for p in points), max(p[1] for p in points)
    pad_lat, pad_lon = (north - south) * 0.35 + 0.0002, (east - west) * 0.35 + 0.0002
    box = {"south": south - pad_lat, "north": north + pad_lat, "west": west - pad_lon, "east": east + pad_lon}
    grid = [
        (
            box["north"] - (box["north"] - box["south"]) * row / (GRID - 1),
            box["west"] + (box["east"] - box["west"]) * column / (GRID - 1),
        )
        for row in range(GRID)
        for column in range(GRID)
    ]
    where, high, ground, sky = await asyncio.gather(
        place(lat, lon), heights(grid), soil(lat, lon), weather.forecast(lat, lon)
    )
    return {
        "lat": round(lat, 6),
        "lon": round(lon, 6),
        "acres": geo.acres(points),
        "place": where,
        "soil": ground,
        "height": {"grid": GRID, "values": high, **box} if len(high) == GRID * GRID else None,
        "weather": {"now": sky["now"], "days": sky["days"][:3]} if sky else None,
        "mandis": mandis(market, (lat, lon)),
        "ms": round((time.perf_counter() - began) * 1000),
    }


def mandis(market: Market, spot: tuple[float, float], limit: int = 5) -> list[Doc]:
    rows = [
        {**{k: m[k] for k in ("id", "name", "district", "state", "lat", "lon", "exact")},
         "km": round(geo.distance_km(spot, (m["lat"], m["lon"])) * 1.25)}
        for m in market.markets.values()
        if m["lat"] is not None
    ]  # fmt: skip
    return sorted(rows, key=lambda row: row["km"])[:limit]

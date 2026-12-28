"""How green each part of a field is, from free Sentinel-2 pictures. Cloudy dots are left out, never filled in."""

import ast
import asyncio
import struct
from datetime import date, timedelta

import httpx

from app.core.clock import iso_now, today
from app.core.http import client
from app.core.ids import stable_hash
from app.store import Doc, DocumentStore

SEARCH = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
CROP = "https://planetarycomputer.microsoft.com/api/data/v1/item/crop/{size}x{size}.npy"
SOURCE = {"name": "Copernicus Sentinel-2, European Space Agency", "url": "https://dataspace.copernicus.eu/"}
SIZE = 20
CLOUDS = {0, 1, 3, 8, 9, 10, 11}
FIRST_YEAR = 2018
_gate = asyncio.Semaphore(6)


def _shape(field: Doc) -> Doc:
    ring = [[point["lon"], point["lat"]] for point in field["points"]]
    return {"type": "Polygon", "coordinates": [[*ring, ring[0]]]}


async def pictures(field: Doc, start: date, end: date, limit: int = 30) -> list[Doc]:
    """Passes of the satellite over the field, one per day, newest first."""
    body = {
        "collections": ["sentinel-2-l2a"],
        "intersects": _shape(field),
        "limit": limit,
        "datetime": f"{start.isoformat()}/{end.isoformat()}",
        "query": {"eo:cloud_cover": {"lt": 55}},
        "sortby": [{"field": "datetime", "direction": "desc"}],
        "fields": {
            "include": ["id", "properties.datetime", "properties.eo:cloud_cover", "properties.s2:processing_baseline"],
            "exclude": ["assets", "links"],
        },
    }
    response = await client().post(SEARCH, json=body, timeout=12)
    response.raise_for_status()
    days: dict[str, Doc] = {}
    for item in response.json().get("features", []):
        found = item["properties"]
        day = found["datetime"][:10]
        row = {
            "item": item["id"],
            "day": day,
            "cloud": found.get("eo:cloud_cover") or 0,
            "base": found.get("s2:processing_baseline") or "0",
        }
        if day not in days or row["cloud"] < days[day]["cloud"]:
            days[day] = row
    return sorted(days.values(), key=lambda row: row["day"], reverse=True)


def unpack(raw: bytes) -> tuple[list[float], tuple[int, ...]]:
    """The numbers of a .npy file, without a numeric library."""
    size = struct.unpack("<H", raw[8:10])[0]
    head = ast.literal_eval(raw[10 : 10 + size].decode())
    kind = {"<u2": "H", "<i2": "h", "<f4": "f", "<f8": "d", "|u1": "B", "<u1": "B", "<i4": "i"}[head["descr"]]
    total = 1
    for side in head["shape"]:
        total *= side
    return list(struct.unpack_from(f"<{total}{kind}", raw, 10 + size)), tuple(head["shape"])


def greenness(raw: bytes, base: str) -> list[float | None]:
    """The plant index (0 to 1) of every dot inside the field; None outside it or under cloud."""
    values, (_, high, wide) = unpack(raw)
    each = high * wide
    red, near, scene = values[:each], values[each : 2 * each], values[2 * each : 3 * each]
    mask = values[3 * each : 4 * each]
    lift = 1000 if float(base or 0) >= 4 else 0
    found: list[float | None] = []
    for i in range(each):
        a, b = max(0.0, red[i] - lift), max(0.0, near[i] - lift)
        clear = int(scene[i]) not in CLOUDS and (not mask or mask[i]) and a + b > 0
        found.append(round(max(0.0, min(1.0, (b - a) / (a + b))), 3) if clear else None)
    return found


async def look(store: DocumentStore, field: Doc, picture: Doc) -> Doc | None:
    """One picture of one field, kept after the first look because the past does not change."""
    shape = stable_hash(str(_shape(field)["coordinates"]), 10)
    key = f"sat_{field['id']}_{shape}_{picture['day']}"
    if kept := await store.get("satellite", key):
        return kept
    async with _gate:
        try:
            response = await client().post(
                CROP.format(size=SIZE),
                params=[
                    ("collection", "sentinel-2-l2a"),
                    ("item", picture["item"]),
                    ("assets", "B04"),
                    ("assets", "B08"),
                    ("assets", "SCL"),
                    ("asset_as_band", "true"),
                ],
                json={"type": "Feature", "properties": {}, "geometry": _shape(field)},
                timeout=22,
            )
            response.raise_for_status()
            cells = greenness(response.content, picture["base"])
        except (httpx.HTTPError, ValueError, KeyError, struct.error):
            return None
    seen = [value for value in cells if value is not None]
    doc = {
        "id": key,
        "user_id": field["user_id"],
        "status": "kept",
        "field_id": field["id"],
        "day": picture["day"],
        "size": SIZE,
        "cells": [-1 if value is None else value for value in cells],
        "clear": len(seen),
        "mean": round(sum(seen) / len(seen), 3) if seen else None,
        "at": iso_now(),
    }
    return await store.put("satellite", doc)


def corner(cells: list[float], size: int = SIZE) -> dict[str, float]:
    """The average of each side of the field: rows run from north to south, columns from west to east."""
    sides: dict[str, list[float]] = {"north": [], "south": [], "west": [], "east": []}
    for i, value in enumerate(cells):
        if value < 0:
            continue
        row, column = divmod(i, size)
        sides["north" if row < size / 2 else "south"].append(value)
        sides["west" if column < size / 2 else "east"].append(value)
    return {name: round(sum(row) / len(row), 3) for name, row in sides.items() if row}


def compare(now: Doc, before: Doc | None) -> Doc:
    """The weakest side today and how the field moved since the picture before."""
    sides = corner(now["cells"], now["size"])
    weak = min(sides, key=lambda name: sides[name]) if sides else ""
    spread = max(sides.values()) - min(sides.values()) if sides else 0
    move = (
        round(now["mean"] - before["mean"], 3)
        if before and before["mean"] is not None and now["mean"] is not None
        else None
    )
    old = corner(before["cells"], before["size"]) if before else {}
    drops = {name: round(value - old[name], 3) for name, value in sides.items() if name in old}
    fell = min(drops, key=lambda name: drops[name]) if drops else ""
    # The whole field paler at once is as often thin cloud or a harvest as a sick crop.
    alike = bool(drops) and max(drops.values()) - min(drops.values()) < 0.06
    level = (
        ("wide" if alike else "fell")
        if move is not None and move < -0.05
        else "patch"
        if spread > 0.09
        else "rose"
        if (move or 0) > 0.05
        else "even"
    )
    return {
        "sides": sides,
        "weak": weak,
        "spread": round(spread, 3),
        "move": move,
        "fell": fell if drops and drops[fell] < -0.03 and not alike else "",
        "level": level,
    }


async def watch(store: DocumentStore, field: Doc, count: int = 5) -> Doc:
    """The latest clear pictures, oldest first, with the reading of the newest one."""
    try:
        found = await pictures(field, today() - timedelta(days=75), today())
    except (httpx.HTTPError, ValueError, KeyError):
        kept = [
            row
            for row in await store.find("satellite", user_id=field["user_id"], limit=80)
            if row["field_id"] == field["id"]
        ]
        looks = sorted(kept, key=lambda row: row["day"])[-count:]
        return {
            "looks": looks,
            "reading": compare(looks[-1], looks[-2] if len(looks) > 1 else None) if looks else None,
            "source": SOURCE,
            "late": True,
        }
    seen = await asyncio.gather(*(look(store, field, picture) for picture in found[: count + 3]))
    dots = max((row["clear"] for row in seen if row), default=0)
    looks = sorted((row for row in seen if row and dots and row["clear"] > dots * 0.7), key=lambda row: row["day"])[
        -count:
    ]
    return {
        "looks": looks,
        "hidden": sum(1 for row in seen if row) - len(looks),
        "source": SOURCE,
        "reading": compare(looks[-1], looks[-2] if len(looks) > 1 else None) if looks else None,
    }


async def year(store: DocumentStore, field: Doc, number: int) -> Doc:
    """Up to four clear pictures spread over one year."""
    looks = []
    spans = [(1, 2), (3, 5), (8, 10), (11, 12)]
    ends = [
        (date(number, first, 1), min(today(), date(number, last, 28)))
        for first, last in spans
        if date(number, first, 1) <= today()
    ]

    async def best(start: date, end: date) -> Doc | None:
        try:
            found = await pictures(field, start, end, 40)
        except (httpx.HTTPError, ValueError, KeyError):
            return None
        for picture in sorted(found, key=lambda row: row["cloud"])[:2]:
            seen = await look(store, field, picture)
            if seen and seen["clear"] > 3:
                return seen
        return None

    looks = [row for row in await asyncio.gather(*(best(*span) for span in ends)) if row]
    return {"year": number, "looks": sorted(looks, key=lambda row: row["day"]), "source": SOURCE}

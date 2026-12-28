"""Crop disease seen by farmers nearby. Only counts and rough distance leave this file, never who or where exactly."""

import math
from collections import defaultdict
from datetime import timedelta

from app.core.clock import today
from app.domain import geo
from app.services import doctor
from app.store import Doc, DocumentStore

REACH, DAYS = 60, 21
SIDES = ("north", "north_east", "east", "south_east", "south", "south_west", "west", "north_west")


def bearing(here: tuple[float, float], there: tuple[float, float]) -> float:
    return math.degrees(math.atan2((there[1] - here[1]) * math.cos(math.radians(here[0])), there[0] - here[0])) % 360


async def reports(store: DocumentStore, user: Doc) -> Doc:
    if not user.get("lat"):
        return {"rows": [], "total": 0, "reach": REACH, "days": DAYS, "placed": False}
    here = (round(user["lat"], 1), round(user["lon"], 1))
    since, half = (today() - timedelta(days=DAYS)).isoformat(), (today() - timedelta(days=DAYS // 2)).isoformat()
    groups: dict[tuple[str, str], list[Doc]] = defaultdict(list)
    for scan in await store.find("scans", status="saved", limit=1000):
        if (
            scan["user_id"] == user["id"]
            or not scan.get("problem")
            or not scan.get("lat")
            or scan.get("created_at", "") < since
        ):
            continue
        km = geo.distance_km(here, (scan["lat"], scan["lon"]))
        if km <= REACH:
            groups[scan.get("crop") or "", scan["problem"]].append({**scan, "km": km})
    mine = set(user.get("crops") or [])
    rows = []
    for (crop, problem), found in groups.items():
        farmers = len({row["user_id"] for row in found})
        near = min(found, key=lambda row: row["km"])
        fresh = sum(row["created_at"] >= half for row in found)
        care = doctor.BY_ID.get(near.get("care_id") or "")
        rows.append(
            {
                "crop": crop,
                "problem": problem,
                "farmers": farmers,
                "km": max(5, round(near["km"] / 5) * 5),
                "mine": crop in mine,
                "turn": round(bearing(here, (near["lat"], near["lon"]))),
                "side": SIDES[round(bearing(here, (near["lat"], near["lon"])) / 45) % 8],
                "growing": fresh > len(found) - fresh,
                "last": max(row["created_at"] for row in found)[:10],
                "demo": all(row.get("demo") for row in found),
                "care": doctor.cited(care, crop) if care else None,
                "level": "stop"
                if crop in mine and (farmers > 1 or near["km"] < 20)
                else "care"
                if crop in mine or farmers > 2
                else "fine",
            }
        )
    order = {"stop": 0, "care": 1, "fine": 2}
    rows.sort(key=lambda row: (order[row["level"]], -row["farmers"], row["km"]))
    return {
        "rows": rows[:12],
        "total": sum(row["farmers"] for row in rows),
        "reach": REACH,
        "days": DAYS,
        "placed": True,
    }


async def neighbours(store: DocumentStore, scan: Doc, reach: float = 30) -> list[str]:
    """Farmers within reach who grow the same crop, to be told that a disease is near."""
    if not scan.get("lat"):
        return []
    found = []
    for user in await store.find("users", limit=1000):
        same = user["id"] != scan["user_id"] and scan.get("crop") in (user.get("crops") or []) and user.get("lat")
        if (
            same
            and not user.get("demo")
            and geo.distance_km((scan["lat"], scan["lon"]), (user["lat"], user["lon"])) <= reach
        ):
            found.append(user["id"])
    return found[:50]

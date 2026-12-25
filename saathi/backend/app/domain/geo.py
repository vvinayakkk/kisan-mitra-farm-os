import csv
import math
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

ACRE = 4046.8564224


def distance_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def area_m2(points: list[tuple[float, float]]) -> float:
    if len(points) < 3:
        return 0.0
    middle = math.radians(sum(point[0] for point in points) / len(points))
    flat = [(lon * 111320 * math.cos(middle), lat * 110574) for lat, lon in points]
    pairs = zip(flat, flat[1:] + flat[:1], strict=True)
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in pairs)) / 2


def acres(points: list[tuple[float, float]]) -> float:
    return round(area_m2(points) / ACRE, 2)


def plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().casefold()
    return re.sub(r"[^a-z]+", " ", text).strip()


@lru_cache
def towns() -> dict[str, tuple[str, float, float]]:
    found: dict[str, tuple[str, float, float]] = {}
    with open(Path(__file__).parent / "india_cities.tsv", encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            found.setdefault(plain(row["name"]), (row["name"], float(row["latitude"]), float(row["longitude"])))
    return found


def town(name: str | None) -> tuple[str, float, float] | None:
    return towns().get(plain(name)) if name else None

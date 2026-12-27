"""Find each mandi's own town in the GeoNames India file (CC BY 4.0) and write app/domain/mandi_places.tsv.

python scripts/locate_mandis.py IN.txt
"""

import csv
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path
from typing import NamedTuple

from app.domain import geo

ROOT = Path(__file__).resolve().parent.parent
REACH_KM = 60
SAME_KM = 6
ALIASES = {"devala": "deola", "sinner": "sinnar", "ahilyanagar": "ahmednagar"}
NOT_TOWNS = {
    "new",
    "old",
    "shri",
    "shree",
    "sri",
    "the",
    "agriculture",
    "krishi",
    "grain",
    "fruit",
    "main",
    "perfect",
    "premium",
}


class Spot(NamedTuple):
    lat: float
    lon: float
    people: int
    district: tuple[str, str]
    seat: bool


def sound(name: str) -> str:
    """One key for the usual spellings of a place: Chandvad and Chandwad, Sinnar and Sinner."""
    text = ALIASES.get(geo.plain(name), geo.plain(name))
    text = text.replace("w", "v").replace("ee", "i").replace("oo", "u").replace("eo", "ev")
    return re.sub(r"(.)\1+", r"\1", text).replace(" ", "")


def read(path: str) -> tuple[dict[str, list[Spot]], dict[str, set[tuple[str, str]]]]:
    """Towns by the sound of their name, and district codes by the sound of theirs."""
    towns, districts, blocks = [], defaultdict(set), {}
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            cell = line.rstrip("\n").split("\t")
            if cell[6] != "P" and cell[7] not in ("ADM2", "ADM3"):
                continue
            names = {sound(name) for name in [cell[1], cell[2], *cell[3].split(",")] if geo.plain(name)}
            if cell[7] == "ADM2":
                for name in names:
                    districts[name].add((cell[10], cell[11]))
            elif cell[7] == "ADM3":
                blocks[tuple(cell[10:13])] = names
            else:
                towns.append((names, cell))
    found: dict[str, list[Spot]] = defaultdict(list)
    for names, cell in towns:
        for name in names:
            if len(name) > 2:
                seat = name in blocks.get(tuple(cell[10:13]), ())
                found[name].append(Spot(float(cell[4]), float(cell[5]), int(cell[14] or 0), (cell[10], cell[11]), seat))
    return found, districts


def choose(rows: list[Spot], centre: tuple[float, float], codes: set[tuple[str, str]]) -> Spot | None:
    """The taluka seat or largest town of that name in the district; a name shared by small villages stays unknown."""
    inside = [r for r in rows if r.district in codes and geo.distance_km(centre, r[:2]) <= 3 * REACH_KM]
    near = inside or [r for r in rows if geo.distance_km(centre, r[:2]) <= REACH_KM and (r.people or r.seat)]
    if not near:
        return None
    best = max(near, key=lambda r: (r.seat, r.people))
    alone = all(geo.distance_km(best[:2], r[:2]) <= SAME_KM for r in near)
    return best if best.people or best.seat or alone else None


def main() -> None:
    places, districts = read(sys.argv[1])
    db = sqlite3.connect(f"file:{ROOT / 'app' / 'data' / 'market.db'}?mode=ro", uri=True)
    rows: dict[tuple[str, str], tuple[str, str]] = {}
    unknown = set()
    for state, district, name in db.execute("select state, district, name from market where exact=0"):
        centre = geo.town(district)
        key = geo.mandi_key(state, district, name)
        if not centre:
            continue
        words = geo.mandi_words(name)
        tries = [words, *re.findall(r"\((.*?)\)", name), *[word for word in words.split()[:1] if word not in NOT_TOWNS]]
        spot = next(
            (s for part in tries if (s := choose(places.get(sound(part), []), centre[1:], districts[sound(district)]))),
            None,
        )
        if spot:
            rows[key] = (f"{spot[0]:.4f}", f"{spot[1]:.4f}")
        else:
            unknown.add(key)
    with open(ROOT / "app" / "domain" / "mandi_places.tsv", "w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerows([*key, *spot] for key, spot in sorted(rows.items()))
    print("placed", len(rows), "unknown", len(unknown - set(rows)))


if __name__ == "__main__":
    main()

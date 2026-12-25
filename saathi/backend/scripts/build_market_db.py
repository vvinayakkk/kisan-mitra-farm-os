"""Pack downloaded mandi days into app/data/market.db: one compressed series per crop and mandi."""

import csv
import gzip
import re
import sqlite3
import struct
import unicodedata
import zlib
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent.parent
DAYS = ROOT / ".cache" / "days"
TARGET = ROOT / "app" / "data" / "market.db"
EPOCH = date(2020, 1, 1)
POINT = struct.Struct("<HIII")


def plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"\(.*?\)|\bapmc\b|\bsub ?yard\b|\bmarket\b|\bf&v\b|\bveg\b", " ", text)
    return re.sub(r"[^a-z]+", " ", text).strip()


def pack(points: list[tuple[int, int, int, int]]) -> bytes:
    return zlib.compress(b"".join(POINT.pack(*point) for point in sorted(points)), 9)


def towns() -> dict[str, tuple[float, float]]:
    found: dict[str, tuple[float, float]] = {}
    with open(ROOT / "app" / "domain" / "india_cities.tsv", encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            found.setdefault(plain(row["name"]), (float(row["latitude"]), float(row["longitude"])))
    return found


def locate(places: dict, market: str, district: str) -> tuple[float | None, float | None, int]:
    centre = places.get(plain(district))
    names = [plain(market), *plain(market).split(" ")[:1]]
    names += [plain(part) for part in re.findall(r"\((.*?)\)", market)]
    for name in names:
        spot = places.get(name)
        if spot and (not centre or abs(spot[0] - centre[0]) + abs(spot[1] - centre[1]) < 2.2):
            return spot[0], spot[1], 1 if centre else 0
    return (*centre, 0) if centre else (None, None, 0)


def main() -> None:
    series: dict[tuple, list] = defaultdict(list)
    states: dict[tuple, list] = defaultdict(list)
    rows_read = 0
    for file in sorted(DAYS.glob("*.tsv.gz")):
        day = (datetime.strptime(file.name[:8], "%Y%m%d").date() - EPOCH).days
        grouped: dict[tuple, list] = defaultdict(list)
        with gzip.open(file, "rt", newline="") as handle:
            for state, district, market, crop, _, _, low, high, modal in csv.reader(handle, delimiter="\t"):
                rows_read += 1
                try:
                    low, high, modal = (round(float(value or 0)) for value in (low, high, modal))
                except ValueError:
                    continue
                if modal <= 0 or modal > 4_000_000:
                    continue
                low = low if modal / 12 < low <= modal else modal
                high = high if modal <= high < modal * 12 else modal
                grouped[(state, district, " ".join(market.split()), crop)].append((low, high, modal))
        by_state: dict[tuple, list] = defaultdict(list)
        for key, values in grouped.items():
            modal = round(median(value[2] for value in values))
            series[key].append((day, min(v[0] for v in values), max(v[1] for v in values), modal))
            by_state[(key[0], key[3])].append(modal)
            by_state[("", key[3])].append(modal)
        for key, values in by_state.items():
            values.sort()
            count = len(values)
            states[key].append(
                (day, values[count // 10], values[min(count - 1, count * 9 // 10)], round(median(values)))
            )
    places = towns()
    TARGET.parent.mkdir(exist_ok=True)
    fresh = TARGET.with_suffix(".new")
    fresh.unlink(missing_ok=True)
    db = sqlite3.connect(fresh)
    db.executescript("""
        create table crop(id integer primary key, name text unique);
        create table market(id integer primary key, state text, district text, name text, lat real, lon real, exact int);
        create table series(crop int, market int, last_day int, points int, data blob, primary key(crop, market)) without rowid;
        create table state_series(crop int, state text, last_day int, data blob, primary key(crop, state)) without rowid;
        create table meta(key text primary key, value text);
    """)
    crops = {name: index for index, name in enumerate(sorted({key[3] for key in series}), 1)}
    markets = {key: index for index, key in enumerate(sorted({key[:3] for key in series}), 1)}
    db.executemany("insert into crop values(?,?)", [(index, name) for name, index in crops.items()])
    db.executemany(
        "insert into market values(?,?,?,?,?,?,?)",
        [(index, *key, *locate(places, key[2], key[1])) for key, index in markets.items()],
    )
    kept = 0
    for key, points in series.items():
        middle = median(point[3] for point in points)
        points = [p for p in points if middle / 12 < p[3] < middle * 12]
        kept += len(points)
        if points:
            row = (crops[key[3]], markets[key[:3]], max(p[0] for p in points), len(points), pack(points))
            db.execute("insert into series values(?,?,?,?,?)", row)
    for (state, crop), points in states.items():
        if crop in crops:
            db.execute(
                "insert into state_series values(?,?,?,?)",
                (crops[crop], state, max(p[0] for p in points), pack(points)),
            )
    files = sorted(DAYS.glob("*.tsv.gz"))
    meta = {
        "rows": rows_read,
        "points": kept,
        "days": len(files),
        "first": files[0].name[:8],
        "last": files[-1].name[:8],
        "built": f"{date.today():%Y%m%d}",
    }
    db.executemany("insert into meta values(?,?)", [(key, str(value)) for key, value in meta.items()])
    db.commit()
    db.execute("vacuum")
    located = db.execute("select count(lat), count(*), sum(exact) from market").fetchone()
    db.close()
    fresh.replace(TARGET)
    print(meta, "crops", len(crops), "markets located", located, "size MB", round(TARGET.stat().st_size / 1e6, 1))


if __name__ == "__main__":
    main()

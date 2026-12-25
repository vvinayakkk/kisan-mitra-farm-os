"""Download day-wise AGMARKNET mandi prices from data.gov.in into .cache/days (resumable).

Usage: DATAGOV_API_KEY=... python scripts/fetch_market_days.py --days 400 --weekly 100
"""

import argparse
import csv
import gzip
import json
import os
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

RESOURCE = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24"
FIELDS = ["State", "District", "Market", "Commodity", "Variety", "Grade", "Min_Price", "Max_Price", "Modal_Price"]
PAGE = 8000
OUT = Path(__file__).resolve().parent.parent / ".cache" / "days"


def page(day: date, offset: int) -> dict:
    query = urllib.parse.urlencode(
        {
            "api-key": os.environ["DATAGOV_API_KEY"],
            "format": "json",
            "limit": PAGE,
            "offset": offset,
            "filters[Arrival_Date]": day.strftime("%d/%m/%Y"),
        }
    )
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{RESOURCE}?{query}", headers={"User-Agent": "kisan-mitra/1.0"})
            with urllib.request.urlopen(request, timeout=90) as response:
                return json.load(response)
        except Exception:
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"failed {day} {offset}")


def fetch(day: date) -> str:
    target = OUT / f"{day:%Y%m%d}.tsv.gz"
    if target.exists():
        return "cached"
    first = page(day, 0)
    rows = list(first.get("records", []))
    total = int(first.get("total") or 0)
    while len(rows) < total:
        more = page(day, len(rows)).get("records", [])
        if not more:
            break
        rows += more
    if len(rows) < total:
        return f"{day} incomplete {len(rows)}/{total}"
    part = target.with_suffix(f".{threading.get_ident()}.part")
    with gzip.open(part, "wt", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t")
        writer.writerows([str(row.get(name, "")).strip() for name in FIELDS] for row in rows)
    part.rename(target)
    return f"{day} {len(rows)}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, default=400)
    parser.add_argument("--weekly", type=int, default=100)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    today = date.today()
    days = [today - timedelta(days=n) for n in range(1, args.days + 1)]
    days += [today - timedelta(days=args.days + 7 * n) for n in range(1, args.weekly + 1)]
    with ThreadPoolExecutor(args.workers) as pool:
        for line in pool.map(lambda day: _safe(day), days):
            if line != "cached":
                print(line, flush=True)


def _safe(day: date) -> str:
    try:
        return fetch(day)
    except Exception as error:
        return f"{day} error {type(error).__name__}"


if __name__ == "__main__":
    main()

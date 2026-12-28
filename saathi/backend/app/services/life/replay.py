"""Looks back at real sales: what the same crop would have fetched on another day."""

import re
from collections import defaultdict
from datetime import date, timedelta
from statistics import median

from app.core.clock import today
from app.services.market import SOURCE, Market
from app.store import Doc

NOTE = re.compile(r"([\d.]+)\s*(quintal|kg)\s*[x×]\s*₹?\s*([\d.]+)", re.I)
WEEKS = 12
# How long each crop keeps in an ordinary store; the rest are dry and keep a season.
KEEPS = {
    **dict.fromkeys(("tomato", "brinjal", "okra", "cauliflower", "cabbage", "chilli", "coriander", "sugarcane"), 1),
    **dict.fromkeys(("banana", "papaya", "grapes", "mango"), 1),
    **dict.fromkeys(("lemon", "pomegranate"), 3),
    **dict.fromkeys(("ginger", "coconut"), 6),
    "potato": 10,
}  # fmt: skip
YEARS = 3


def keeps(crop: str) -> int:
    return KEEPS.get(crop, WEEKS)


def sale(entry: Doc) -> tuple[float, float] | None:
    """Quintals and rupees per quintal of one sale, when both were written down."""
    qty = float(entry.get("qty") or 0) / (100 if entry.get("unit") == "kg" else 1)
    if not qty and (found := NOTE.search(entry.get("text") or "")):
        qty = float(found[1]) / (100 if found[2].lower() == "kg" else 1)
    return (qty, entry["amount"] / qty) if qty > 0 else None


def replay(market: Market, user: Doc, entry: Doc) -> Doc | None:
    """One sale with the market around it. The market's change in rupees is added to the farmer's own rate."""
    known = sale(entry)
    line = market.history(
        entry["crop"], state=user.get("state") or "", days=(today() - date.fromisoformat(entry["day"])).days + 40
    )
    line = line or market.history(entry["crop"], days=(today() - date.fromisoformat(entry["day"])).days + 40)
    sold = date.fromisoformat(entry["day"])
    around = [point["modal"] for point in line if abs((date.fromisoformat(point["day"]) - sold).days) <= 4]
    if not around:
        return None
    base = median(around)
    qty, rate = known or (entry["amount"] / base, base)
    points = []
    for week in range(-4, WEEKS + 1):
        day = sold + timedelta(days=7 * week)
        near = [point["modal"] for point in line if abs((date.fromisoformat(point["day"]) - day).days) <= 4]
        if near and day <= today():
            price = max(1.0, rate + (median(near) - base) * min(1.0, rate / base))
            points.append(
                {"week": week, "day": day.isoformat(), "price": round(price), "gain": round((price - rate) * qty)}
            )
    later = [point for point in points if 0 < point["week"] <= keeps(entry["crop"])]
    best = max(later, key=lambda point: point["gain"], default=None)
    return {
        "id": entry["id"],
        "crop": entry["crop"],
        "day": entry["day"],
        "quantity": round(qty, 1),
        "guessed": known is None,
        "rate": round(rate),
        "amount": round(entry["amount"]),
        "points": points,
        "keeps": keeps(entry["crop"]),
        "best": best if best and best["gain"] > 0 else None,
    }


def months(market: Market, crop: str, state: str) -> tuple[list[Doc], int]:
    """The usual price of each month against the year's middle, and how many years that rests on."""
    line = market.history(crop, state=state, days=3650) or market.history(crop, days=3650)
    years: dict[str, list[int]] = defaultdict(list)
    for point in line:
        years[point["day"][:4]].append(point["modal"])
    found: dict[int, list[float]] = defaultdict(list)
    for point in line:
        found[int(point["day"][5:7])].append(point["modal"] / median(years[point["day"][:4]]))
    rows = [{"month": month, "level": round(100 * median(levels))} for month, levels in sorted(found.items())]
    return rows, round(len({point["day"][:7] for point in line}) / 12)


def season(market: Market, user: Doc, entries: list[Doc], crop: str | None = None) -> Doc:
    sales = [
        row
        for row in entries
        if row["kind"] == "income"
        and row.get("crop")
        and row.get("amount")
        and (not crop or row["crop"] == crop)
        and row.get("category") in ("sale", "", None)
    ]
    rows = [found for row in sales[:12] if (found := replay(market, user, row))]
    missed = max(rows, key=lambda row: (row["best"] or {}).get("gain", 0), default=None)
    main = crop or (missed or {}).get("crop") or next(iter(user.get("crops") or []), None)
    calendar, years = months(market, main, user.get("state") or "") if main else ([], 0)
    top = max(calendar, key=lambda row: row["level"], default=None)
    return {
        "rows": rows,
        "missed": missed if missed and missed["best"] else None,
        "crop": main,
        "months": calendar,
        "years": years,
        "top": top,
        "source": SOURCE,
    }

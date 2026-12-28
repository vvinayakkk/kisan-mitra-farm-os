"""Checks a mandi sale slip: the sums, the cuts, and the rate against that day's market."""

from datetime import date

from app.core.clock import today
from app.domain import crops
from app.services.market import Market
from app.store import Doc

READ = """Read this photo of an Indian mandi sale slip, patti or bill. Copy only what is written. Return only JSON:
{"bill": true or false, "mandi": "", "trader": "", "day": "YYYY-MM-DD or empty", "crop": "english crop name",
"quantity": number in quintals or null,
"rate": rupees per quintal or null, "gross": total before cuts or null,
"cuts": [{"name": "commission|loading|weighing|market_fee|packing|transport|advance|other", "label": "word as
written", "amount": number}],
"paid": final amount paid or null, "seen": "one sentence in {language} on how clear the slip is"}
Turn kg into quintals (100 kg is 1). Never guess a number that cannot be read."""
CUTS = ("commission", "loading", "weighing", "market_fee", "packing", "transport", "advance", "other")


def _number(value: object) -> float:
    try:
        return max(0.0, float(str(value or 0).replace(",", "").replace("₹", "")))
    except ValueError:
        return 0.0


def check(market: Market, bill: Doc, here: tuple[float, float] | None, state: str) -> Doc:
    crop = crops.resolve(str(bill.get("crop") or "")) or ""
    qty, rate = _number(bill.get("quantity")), _number(bill.get("rate"))
    gross = round(qty * rate) or round(_number(bill.get("gross")))
    cuts = [
        {
            "name": cut.get("name") if cut.get("name") in CUTS else "other",
            "label": str(cut.get("label") or "")[:30],
            "amount": round(_number(cut.get("amount"))),
        }
        for cut in (bill.get("cuts") or [])[:12]
        if isinstance(cut, dict) and _number(cut.get("amount"))
    ]
    taken = sum(cut["amount"] for cut in cuts)
    paid = round(_number(bill.get("paid"))) or max(0, gross - taken)
    try:
        day = date.fromisoformat(str(bill.get("day") or "")[:10])
    except ValueError:
        day = today()
    day = min(day, today())
    fair = average(market, crop, here, state, day, str(bill.get("mandi") or "")) if crop else None
    miss = gross - taken - paid
    flags = []
    if gross and miss > max(5, gross * 0.002):
        flags.append({"kind": "sum", "level": "stop", "amount": miss})
    if gross and taken:
        flags.append(
            {
                "kind": "cuts",
                "level": "care" if taken > gross * 0.06 else "fine",
                "amount": taken,
                "share": round(100 * taken / gross, 1),
            }
        )
    if fair and rate:
        gap = round(rate - fair["price"])
        flags.append(
            {
                "kind": "rate",
                "level": "care" if gap < -fair["price"] * 0.04 else "fine",
                "amount": gap,
                "total": round(gap * qty),
            }
        )
    level = (
        "stop"
        if any(f["level"] == "stop" for f in flags)
        else "care"
        if any(f["level"] == "care" for f in flags)
        else "fine"
    )
    return {
        "crop": crop,
        "mandi": str(bill.get("mandi") or "")[:60],
        "trader": str(bill.get("trader") or "")[:60],
        "day": day.isoformat(),
        "quantity": qty,
        "rate": round(rate),
        "gross": gross,
        "cuts": cuts,
        "taken": taken,
        "paid": paid,
        "fair": fair,
        "flags": flags,
        "level": level,
        "lost": max(0, miss) + max(0, -round((rate - fair["price"]) * qty) if fair and rate else 0),
    }


def average(
    market: Market, crop: str, here: tuple[float, float] | None, state: str, day: date, place: str = ""
) -> Doc | None:
    """The usual price on that day: the named mandi first, else the nearest one, else the state."""
    named = market.quotes(crop, near=here, place=place.split()[0], limit=1, days=60) if place.split() else []
    quote = next(iter(named or market.quotes(crop, near=here, limit=1, days=60)), None)
    back = (today() - day).days + 12
    line = market.history(crop, market=quote["market_id"], days=back) if quote else []
    at = min(line, key=lambda p: abs((date.fromisoformat(p["day"]) - day).days), default=None)
    if not at or abs((date.fromisoformat(at["day"]) - day).days) > 7:
        line = market.history(crop, state=(quote or {}).get("state") or state, days=back)
        at = min(line, key=lambda p: abs((date.fromisoformat(p["day"]) - day).days), default=None)
        return {"price": at["modal"], "day": at["day"], "name": (quote or {}).get("state") or state} if at else None
    return {"price": at["modal"], "min": at["min"], "max": at["max"], "day": at["day"], "name": quote["name"]}

"""Crop loss under the crop insurance scheme: what counts, how long there is to report, and what to photograph."""

from datetime import datetime, timedelta

from app.core.clock import IST, now
from app.domain import crops
from app.store import Doc

SOURCE = {"name": "Pradhan Mantri Fasal Bima Yojana", "url": "https://pmfby.gov.in/"}
CAUSES = {
    "hail": {"art": "hail", "cut": False},
    "flood": {"art": "flood", "cut": False},
    "cloudburst": {"art": "cloudburst", "cut": False},
    "landslide": {"art": "landslide", "cut": False},
    "lightning_fire": {"art": "fire", "cut": False},
    "animals": {"art": "boar", "cut": False},
    "cut_rain": {"art": "rain", "cut": True},
    "cut_storm": {"art": "storm", "cut": True},
}
SHOTS = ("wide", "close", "damage", "mark")
WINDOW = 72


def moment(value: str) -> datetime:
    try:
        at = datetime.fromisoformat(value)
    except ValueError:
        return now()
    at = at if at.tzinfo else at.replace(tzinfo=IST)
    return min(at, now())


def view(row: Doc, price: float | None) -> Doc:
    at = moment(str(row.get("at") or ""))
    ends = at + timedelta(hours=WINDOW)
    info = crops.BY_ID.get(row.get("crop") or "")
    yields = sum(info["yield_q_acre"]) / 2 if info else 0
    value = yields * float(row.get("acres") or 1) * float(row.get("share") or 0) / 100 * price if price else None
    return {
        **row,
        "ends": ends.isoformat(timespec="minutes"),
        "left": round((ends - now()).total_seconds() / 3600, 1),
        "value": round(value) if value else None,
    }

import asyncio
from statistics import median

from fastapi import APIRouter, HTTPException

from app.api.deps import ContainerDep, UserDep
from app.domain import crops
from app.services.market import SOURCE, TRUCK_RATE
from app.store import Doc

router = APIRouter(prefix="/v1/market", tags=["market"])


def _here(user: Doc) -> tuple[float, float] | None:
    return (user["lat"], user["lon"]) if user.get("lat") else None


@router.get("/board")
async def board(user: UserDep, c: ContainerDep, state: str | None = None) -> Doc:
    where = user.get("state") or "" if state is None else state
    near = _here(user) if state is None else None
    rows = await asyncio.to_thread(c.market.board, near, where, user.get("crops") or [])
    states = sorted({market["state"] for market in c.market.markets.values()})
    return {**c.market.freshness(), "rows": rows, "state": where, "states": states, "source": SOURCE}


@router.get("/crop/{crop}")
async def crop_view(crop: str, user: UserDep, c: ContainerDep, market: int | None = None, days: int = 365) -> Doc:
    if crop not in crops.BY_ID:
        raise HTTPException(404, "Crop not found")
    rate = float(user.get("transport_rate") or TRUCK_RATE)
    state = user.get("state") or ""
    found = await asyncio.to_thread(c.market.outlook, crop, _here(user), state, rate)
    if not found:
        raise HTTPException(404, "No recent prices")
    place = c.market.markets.get(market) if market else None
    line = c.market.history(crop, market=market, days=min(days, 1200)) if place else []
    where = place["name"] if place and line else found["nearest"]["state"]
    line = line or c.market.history(crop, state=found["nearest"]["state"], days=min(days, 1200))
    return {
        **found,
        "history": line,
        "line": where,
        "varieties": c.market.varieties(crop, market or found["nearest"]["market_id"])[:12],
        **{"freshness": c.market.freshness()},
    }


@router.get("/quotes/{crop}")
async def quotes(
    crop: str, user: UserDep, c: ContainerDep, sort: str = "near", state: str = "", q: str = "", days: int = 10
) -> list[Doc]:
    if crop not in crops.BY_ID:
        raise HTTPException(404, "Crop not found")
    rate = float(user.get("transport_rate") or TRUCK_RATE)
    days = min(max(days, 1), 45)
    rows = c.market.quotes(crop, near=_here(user), state=state, place=q, sort=sort, limit=60, days=days, rate=rate)
    return flag_odd(rows, c.market.quotes(crop, near=_here(user), state=state, limit=60, days=days))


def flag_odd(rows: list[Doc], around: list[Doc]) -> list[Doc]:
    """Marks a price far from what the mandis around are paying, with the same limits as the best mandi pick."""
    middle = median(row["modal"] for row in around) if len(around) > 3 else 0
    return [{**row, "odd": bool(middle) and not middle / 1.6 <= row["modal"] <= middle * 1.6} for row in rows]

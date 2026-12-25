import asyncio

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
    return c.market.quotes(
        crop, near=_here(user), state=state, place=q, sort=sort, limit=60, days=min(max(days, 1), 45), rate=rate
    )

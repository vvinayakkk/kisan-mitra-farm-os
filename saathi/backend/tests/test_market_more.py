"""Checks for the odd price flag and for keeping a farmer's exact home out of the exchange map."""

import asyncio

from app.api.routes_market import flag_odd
from app.services import exchange
from app.services.market import Market
from app.store.sqlite import SqliteStore


def test_odd_price_is_flagged_only_with_enough_mandis() -> None:
    around = [{"modal": price} for price in (1000, 1050, 1100, 1000, 4000)]
    assert [row["odd"] for row in flag_odd(around, around)] == [False, False, False, False, True]
    assert not any(row["odd"] for row in flag_odd(around[-2:], around[-2:]))


def test_other_farmers_see_a_blurred_spot() -> None:
    async def run() -> None:
        store, market = SqliteStore(":memory:"), Market()
        await store.open()
        try:
            owner = {"id": "u1", "name": "A", "lat": 20.12345, "lon": 74.12345}
            other = {"id": "u2", "name": "B", "lat": 20.08, "lon": 74.11}
            posted = await exchange.post(store, owner, kind="rent", item="Tractor", price=800, per="hour")
            seen = next(row for row in await exchange.browse(store, market, other) if row["id"] == posted["id"])
            own = next(row for row in await exchange.browse(store, market, owner) if row["id"] == posted["id"])
        finally:
            await store.close()
        assert (seen["lat"], seen["lon"]) == (20.12, 74.12) and seen["km"] > 0 and not seen["mine"]
        assert (own["lat"], own["lon"]) == (20.12345, 74.12345) and own["mine"]

    asyncio.run(run())

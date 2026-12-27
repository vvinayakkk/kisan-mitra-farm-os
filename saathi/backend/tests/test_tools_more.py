"""Checks for moving work, correcting a sowing date, closing a crop and pausing a price alert."""

import asyncio
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.api import routes_farm as routes
from app.core.clock import today
from app.services import farm
from app.store.sqlite import SqliteStore

USER = {"id": "u1", "land_acres": 2}


def with_store(check) -> None:
    async def run() -> None:
        store = SqliteStore(":memory:")
        await store.open()
        try:
            await check(SimpleNamespace(store=store, market=SimpleNamespace(quotes=lambda *a, **k: [{"modal": 500}])))
        finally:
            await store.close()

    asyncio.run(run())


def test_work_moves_is_dropped_and_comes_back() -> None:
    async def check(c) -> None:
        task = await farm.add_task(c.store, USER, "weed", today())
        later = today() + timedelta(days=3)
        moved = await routes.change_task(task["id"], routes.TaskChange(day=later), USER, c)
        assert moved["day"] == later.isoformat() and moved["title"] == "weed"
        await routes.change_task(task["id"], routes.TaskChange(status="dropped"), USER, c)
        assert not (await farm.snapshot(c.store, USER))["tasks"]
        await routes.change_task(task["id"], routes.TaskChange(status="open"), USER, c)
        done = await routes.task_step(task["id"], "done", USER, c)
        assert (await c.store.get("entries", done["entry"]))["text"] == "weed"
        with pytest.raises(HTTPException):
            await routes.change_task(task["id"], routes.TaskChange(day=later), {"id": "u2"}, c)

    with_store(check)


def test_new_sowing_date_lays_the_work_out_again() -> None:
    async def check(c) -> None:
        crop, tasks = await farm.start_crop(c.store, USER, "wheat", today(), 1, None)
        await farm.finish_task(c.store, USER, tasks[0])
        sown = today() + timedelta(days=10)
        await routes.change_crop(crop["id"], routes.CropChange(sown=sown), USER, c)
        after = await c.store.find("tasks", user_id="u1", status="open", limit=400)
        assert len(after) == len(tasks) - 1
        assert min(task["day"] for task in after) >= sown.isoformat()

    with_store(check)


def test_closing_a_crop_puts_its_work_away_and_back() -> None:
    async def check(c) -> None:
        crop, tasks = await farm.start_crop(c.store, USER, "wheat", today(), 1, None)
        await routes.change_crop(crop["id"], routes.CropChange(status="harvested"), USER, c)
        snap = await farm.snapshot(c.store, USER)
        assert not snap["crops"] and not snap["tasks"]
        assert [row["id"] for row in await routes.past_crops(USER, c)] == [crop["id"]]
        await routes.change_crop(crop["id"], routes.CropChange(status="growing"), USER, c)
        assert len((await farm.snapshot(c.store, USER))["tasks"]) == len(tasks)

    with_store(check)


def test_paused_alert_stays_listed_but_does_not_ring() -> None:
    async def check(c) -> None:
        row = {"id": "a1", "user_id": "u1", "status": "active", "crop": "onion", "direction": "above", "price": 400}
        await c.store.put("alerts", row)
        await routes.change_alert("a1", routes.AlertChange(status="paused"), USER, c)
        assert not (await farm.snapshot(c.store, USER))["alerts"]
        [seen] = await routes.alert_list(USER, c)
        assert seen["reached"] and seen["status"] == "paused" and seen["now"]["modal"] == 500

    with_store(check)
    with pytest.raises(ValidationError):
        routes.AlertChange(price=-1)

"""What pages keep can be changed by voice, and taken back."""

import asyncio

import pytest

from app.agent import keep
from app.agent.tools import undo


class Store:
    def __init__(self):
        self.docs = {}

    async def get(self, collection, key):
        return self.docs.get((collection, key))

    async def put(self, collection, doc):
        self.docs[collection, doc["id"]] = doc
        return doc

    async def delete(self, collection, key):
        self.docs.pop((collection, key), None)

    async def find(self, collection, limit=50, **match):
        rows = [doc for (kind, _), doc in self.docs.items() if kind == collection]
        return [row for row in rows if all(row.get(k) == v for k, v in match.items())][:limit]


class Ctx:
    def __init__(self):
        self.c = type("C", (), {"store": Store()})()
        self.user = {"id": "u1"}
        self.said = ""

    async def save(self, kind, data, undo=()):
        return {"id": "card", "kind": kind, "data": data, "undo": list(undo), "status": "done"}

    def kept(self, kind):
        return [doc["value"] for doc in self.c.store.docs.values() if doc.get("kind") == kind]


def run(work):
    return asyncio.run(work)


def test_scheme_is_marked_applied_and_taken_back():
    ctx = Ctx()
    result = run(keep.track_scheme(ctx, "PM Kisan"))
    assert ctx.kept("applications")[0]["status"] == "applied"
    assert "pm-kisan" in next(iter(ctx.c.store.docs))[1]
    run(undo(ctx.c, result.card))
    assert ctx.kept("applications") == []


def test_undo_brings_back_the_older_value():
    ctx = Ctx()
    run(keep.set_budget(ctx, "seed", 4000))
    second = run(keep.set_budget(ctx, "seed", 6000))
    run(undo(ctx.c, second.card))
    assert ctx.kept("budget") == [{"limit": 4000}]


def test_a_due_is_paid_in_parts_and_never_too_much():
    ctx = Ctx()
    run(keep.add_due(ctx, "Ramesh", 500, "get"))
    run(keep.pay_due(ctx, "Ramesh", 200))
    assert not ctx.kept("dues")[0].get("done")
    run(keep.pay_due(ctx, "Ramesh", 900))
    due = ctx.kept("dues")[0]
    assert due["done"] and [part["amount"] for part in due["paid"]] == [200, 300]
    with pytest.raises(LookupError):
        run(keep.pay_due(ctx, "Ramesh"))


def test_paper_uses_the_key_the_page_uses():
    ctx = Ctx()
    run(keep.have_paper(ctx, "आधार कार्ड"))
    run(keep.have_paper(ctx, "land record", have=False))
    keys = {doc["key"]: doc["value"]["state"] for doc in ctx.c.store.docs.values()}
    assert keys == {"aadhaar": "have", "land": "need"}
    with pytest.raises(LookupError):
        run(keep.have_paper(ctx, "newspaper"))


def test_only_the_named_alert_is_paused():
    ctx = Ctx()
    for crop in ("onion", "wheat"):
        doc = {"id": crop, "user_id": "u1", "crop": crop, "price": 2000, "direction": "above", "status": "active"}
        run(ctx.c.store.put("alerts", doc))
    run(keep.change_alert(ctx, "paused", "onion"))
    assert ctx.c.store.docs["alerts", "onion"]["status"] == "paused"
    assert ctx.c.store.docs["alerts", "wheat"]["status"] == "active"

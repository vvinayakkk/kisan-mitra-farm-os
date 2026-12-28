"""Family members who see a farm. The farmer picks what each one sees, and can end it at any time."""

import secrets
from datetime import datetime, timedelta

from app.core.clock import iso_now, now
from app.core.ids import new_id
from app.services import farm
from app.store import Doc, DocumentStore

SEES = ("work", "crops", "money", "land")
LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
DAYS, MOST = 7, 8


async def links(store: DocumentStore, user: Doc) -> list[Doc]:
    """Everyone linked to this farmer, on either side."""
    return [
        row
        for row in await store.find("links", limit=1000)
        if user["id"] in (row["user_id"], row.get("member_id")) and row["status"] != "ended"
    ]


def _old(link: Doc) -> bool:
    return link["status"] == "invited" and datetime.fromisoformat(link["until"]) < now()


async def renew(store: DocumentStore, user: Doc, link_id: str) -> Doc:
    """A new code for someone who did not join in time, with the same doors."""
    link = await store.get("links", link_id)
    if not link or link["user_id"] != user["id"] or link["status"] != "invited":
        raise LookupError("no such family member")
    until = (now() + timedelta(days=DAYS)).isoformat(timespec="seconds")
    return await store.put(
        "links", {**link, "code": "".join(secrets.choice(LETTERS) for _ in range(8)), "until": until}
    )


async def invite(store: DocumentStore, user: Doc, name: str, relation: str, sees: list[str]) -> Doc:
    live = [row for row in await links(store, user) if row["user_id"] == user["id"] and not _old(row)]
    if len(live) >= MOST:
        raise ValueError("the family list is full")
    return await store.put(
        "links",
        {
            "id": new_id("lnk"),
            "user_id": user["id"],
            "status": "invited",
            "name": name.strip()[:40],
            "relation": relation[:20],
            "code": "".join(secrets.choice(LETTERS) for _ in range(8)),
            "until": (now() + timedelta(days=DAYS)).isoformat(timespec="seconds"),
            "sees": [key for key in SEES if key in sees],
            "farmer": user.get("name") or "",
        },
    )


async def join(store: DocumentStore, user: Doc, code: str) -> Doc:
    asked = code.strip().upper().replace(" ", "").replace("-", "")
    link = (
        next(
            (
                row
                for row in await store.find("links", status="invited", limit=1000)
                if secrets.compare_digest(str(row["code"]), asked)
            ),
            None,
        )
        if len(asked) == 8 and asked.isascii()
        else None
    )
    if not link or datetime.fromisoformat(link["until"]) < now():
        raise LookupError("this code is not right or is too old")
    if link["user_id"] == user["id"]:
        raise ValueError("this is your own code")
    return await store.put(
        "links", {**link, "status": "joined", "member_id": user["id"], "joined": iso_now(), "code": ""}
    )


async def change(
    store: DocumentStore, user: Doc, link_id: str, sees: list[str] | None = None, end: bool = False
) -> tuple[Doc, Doc]:
    """Only the farmer changes what is seen; either side can end the link."""
    link = await store.get("links", link_id)
    if not link or user["id"] not in (link["user_id"], link.get("member_id")) or link["status"] == "ended":
        raise LookupError("no such family member")
    if end:
        was = {"status": link["status"], "code": link["code"], "by": user["id"], "at": iso_now()}
        return link, await store.put("links", {**link, "status": "ended", "code": "", "was": was})
    if link["user_id"] != user["id"]:
        raise LookupError("only the farmer can change this")
    return link, await store.put("links", {**link, "sees": [key for key in SEES if key in (sees or [])]})


async def back(store: DocumentStore, user: Doc, link_id: str) -> Doc:
    """Takes back an end pressed by mistake: only by the one who pressed it, and only for a few minutes."""
    link = await store.get("links", link_id)
    was = (link or {}).get("was")
    if not link or link["status"] != "ended" or not was or was["by"] != user["id"]:
        raise LookupError("no such family member")
    if now() - datetime.fromisoformat(was["at"]) > timedelta(minutes=5):
        raise LookupError("this was ended some time ago")
    return await store.put("links", {**link, "status": was["status"], "code": was["code"], "was": None})


async def allowed(store: DocumentStore, user: Doc, link_id: str, what: str) -> tuple[Doc, Doc]:
    """The link and the farmer, when this member may see that part of the farm."""
    link = await store.get("links", link_id)
    if not link or link.get("member_id") != user["id"] or link["status"] != "joined" or what not in link["sees"]:
        raise LookupError("the farmer has not shared this")
    owner = await store.get("users", link["user_id"])
    if not owner:
        raise LookupError("no such farmer")
    return link, owner


async def view(store: DocumentStore, user: Doc) -> Doc:
    mine, theirs = [], []
    for link in await links(store, user):
        if link["user_id"] == user["id"]:
            mine.append(
                {
                    "old": _old(link),
                    **{
                        k: link.get(k)
                        for k in ("id", "status", "name", "relation", "code", "until", "sees", "joined", "demo")
                    },
                }
            )
            continue
        owner = await store.get("users", link["user_id"])
        if not owner:
            continue
        snap = await farm.snapshot(store, owner)
        sees = link["sees"]
        shared: Doc = {
            "id": link["id"],
            "farmer": owner.get("name") or "",
            "village": owner.get("village") or "",
            "relation": link["relation"],
            "sees": sees,
        }
        if "work" in sees:
            shared["tasks"] = [
                {k: row.get(k) for k in ("id", "title", "day", "time", "crop")} for row in snap["tasks"][:8]
            ]
        if "crops" in sees:
            shared["crops"] = [
                {k: row.get(k) for k in ("crop", "age", "days", "percent", "acres", "harvest")} for row in snap["crops"]
            ]
        if "money" in sees:
            total = farm.ledger(snap["entries"])
            shared["money"] = {k: total[k] for k in ("income", "expense", "profit")}
        if "land" in sees:
            shared["land"] = [
                {k: row.get(k) for k in ("name", "acres", "points", "height", "soil")} for row in snap["fields"]
            ]
        theirs.append(shared)
    return {"members": mine, "farms": theirs, "sees": SEES}

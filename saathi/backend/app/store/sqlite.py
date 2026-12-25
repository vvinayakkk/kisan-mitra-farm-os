from pathlib import Path

import aiosqlite
import orjson

from app.core.clock import iso_now, next_revision
from app.store.base import Doc

SCHEMA = """
CREATE TABLE IF NOT EXISTS docs (
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    user_id TEXT,
    status TEXT,
    updated_at TEXT NOT NULL,
    body BLOB NOT NULL,
    PRIMARY KEY (collection, id)
);
CREATE INDEX IF NOT EXISTS docs_user ON docs (collection, user_id, updated_at);
CREATE INDEX IF NOT EXISTS docs_status ON docs (collection, status, updated_at);
"""


class SqliteStore:
    def __init__(self, path: str) -> None:
        self._path = path
        self._db: aiosqlite.Connection | None = None

    @property
    def db(self) -> aiosqlite.Connection:
        if self._db is None:
            raise RuntimeError("store not opened")
        return self._db

    async def open(self) -> None:
        if self._path != ":memory:":
            Path(self._path).parent.mkdir(parents=True, exist_ok=True)
        self._db = await aiosqlite.connect(self._path)
        await self._db.execute("PRAGMA journal_mode=WAL")
        await self._db.execute("PRAGMA synchronous=NORMAL")
        await self._db.executescript(SCHEMA)
        await self._db.commit()

    async def close(self) -> None:
        if self._db is not None:
            await self._db.close()
            self._db = None

    async def get(self, collection: str, doc_id: str) -> Doc | None:
        async with self.db.execute(
            "SELECT body FROM docs WHERE collection = ? AND id = ?", (collection, doc_id)
        ) as cursor:
            row = await cursor.fetchone()
        return orjson.loads(row[0]) if row else None

    async def put(self, collection: str, doc: Doc) -> Doc:
        doc = {**doc, "updated_at": iso_now()}
        doc.setdefault("created_at", doc["updated_at"])
        await self.db.execute(
            "INSERT OR REPLACE INTO docs VALUES (?, ?, ?, ?, ?, ?)",
            (collection, doc["id"], doc.get("user_id"), doc.get("status"), doc["updated_at"], orjson.dumps(doc)),
        )
        await self.db.commit()
        return doc

    async def delete(self, collection: str, doc_id: str) -> None:
        await self.db.execute("DELETE FROM docs WHERE collection = ? AND id = ?", (collection, doc_id))
        await self.db.commit()

    async def replace_if_current(self, collection: str, previous: Doc, doc: Doc) -> bool:
        doc = {
            **doc,
            "updated_at": next_revision(iso_now(), previous.get("updated_at"))
            if collection == "care_notes"
            else iso_now(),
        }
        async with self.db.execute(
            "UPDATE docs SET user_id=?, status=?, updated_at=?, body=? WHERE collection=? AND id=? AND body=?",
            (
                doc.get("user_id"),
                doc.get("status"),
                doc["updated_at"],
                orjson.dumps(doc),
                collection,
                previous["id"],
                orjson.dumps(previous),
            ),
        ) as cursor:
            changed = cursor.rowcount == 1
        await self.db.commit()
        return changed

    async def create_if_missing(self, collection: str, doc: Doc) -> bool:
        doc = {**doc, "updated_at": iso_now()}
        doc.setdefault("created_at", doc["updated_at"])
        async with self.db.execute(
            "INSERT OR IGNORE INTO docs VALUES (?, ?, ?, ?, ?, ?)",
            (collection, doc["id"], doc.get("user_id"), doc.get("status"), doc["updated_at"], orjson.dumps(doc)),
        ) as cursor:
            created = cursor.rowcount == 1
        await self.db.commit()
        return created

    async def find(
        self, collection: str, *, user_id: str | None = None, status: str | None = None, limit: int = 100
    ) -> list[Doc]:
        query = "SELECT body FROM docs WHERE collection = ?"
        params: list[object] = [collection]
        if user_id is not None:
            query += " AND user_id = ?"
            params.append(user_id)
        if status is not None:
            query += " AND status = ?"
            params.append(status)
        query += " ORDER BY updated_at DESC LIMIT ?"
        params.append(limit)
        async with self.db.execute(query, params) as cursor:
            rows = await cursor.fetchall()
        return [orjson.loads(row[0]) for row in rows]

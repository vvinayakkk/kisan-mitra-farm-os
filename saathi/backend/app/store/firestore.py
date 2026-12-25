from typing import Any

from app.core.clock import iso_now
from app.store.base import Doc


class FirestoreStore:
    def __init__(self, project: str | None = None, prefix: str = "saathi_") -> None:
        self._project = project
        self._prefix = prefix
        self._client: Any = None

    async def open(self) -> None:
        from google.cloud import firestore

        self._client = firestore.AsyncClient(project=self._project or None)

    async def close(self) -> None:
        if self._client is not None:
            self._client.close()

    def _col(self, collection: str) -> Any:
        return self._client.collection(self._prefix + collection)

    async def get(self, collection: str, doc_id: str) -> Doc | None:
        snapshot = await self._col(collection).document(doc_id).get()
        return snapshot.to_dict() if snapshot.exists else None

    async def put(self, collection: str, doc: Doc) -> Doc:
        doc = {**doc, "updated_at": iso_now()}
        doc.setdefault("created_at", doc["updated_at"])
        await self._col(collection).document(doc["id"]).set(doc)
        return doc

    async def delete(self, collection: str, doc_id: str) -> None:
        await self._col(collection).document(doc_id).delete()

    async def replace_if_current(self, collection: str, previous: Doc, doc: Doc) -> bool:
        from google.cloud.firestore import async_transactional

        reference = self._col(collection).document(previous["id"])

        @async_transactional
        async def replace(transaction: Any) -> bool:
            snapshot = await reference.get(transaction=transaction)
            if not snapshot.exists or snapshot.to_dict() != previous:
                return False
            transaction.set(
                reference,
                {**doc, "updated_at": iso_now()},
            )
            return True

        return await replace(self._client.transaction())

    async def create_if_missing(self, collection: str, doc: Doc) -> bool:
        from google.api_core.exceptions import AlreadyExists

        doc = {**doc, "updated_at": iso_now()}
        doc.setdefault("created_at", doc["updated_at"])
        try:
            await self._col(collection).document(doc["id"]).create(doc)
        except AlreadyExists:
            return False
        return True

    async def find(
        self, collection: str, *, user_id: str | None = None, status: str | None = None, limit: int = 100
    ) -> list[Doc]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        query = self._col(collection)
        if user_id is not None:
            query = query.where(filter=FieldFilter("user_id", "==", user_id))
        if status is not None:
            query = query.where(filter=FieldFilter("status", "==", status))
        if collection == "messages" and user_id is not None:
            from google.api_core.exceptions import FailedPrecondition

            try:
                ordered = query.order_by("updated_at", direction="DESCENDING")
                return [snapshot.to_dict() async for snapshot in ordered.limit(limit).stream()]
            except FailedPrecondition:
                # Older installations may still be building the conversation index.
                pass
        docs = [snapshot.to_dict() async for snapshot in query.limit(500).stream()]
        docs.sort(key=lambda doc: doc.get("updated_at", ""), reverse=True)
        return docs[:limit]

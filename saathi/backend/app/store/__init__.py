from app.config import Settings
from app.store.base import Doc, DocumentStore


def build_store(settings: Settings) -> DocumentStore:
    if settings.store_backend == "firestore":
        from app.store.firestore import FirestoreStore

        return FirestoreStore(settings.firebase_project_id or None)
    from app.store.sqlite import SqliteStore

    return SqliteStore(settings.sqlite_path)


__all__ = ["Doc", "DocumentStore", "build_store"]

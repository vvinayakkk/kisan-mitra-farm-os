from typing import Any

from app.core.ids import stable_hash
from app.store import Doc, DocumentStore

PROFILE_FIELDS = (
    "name", "language", "friend", "scarf", "village", "district", "state", "lat", "lon", "land_acres", "crops",
    "livestock", "equipment", "irrigation", "age", "gender", "owner", "onboarded", "toured",
    "transport_rate", "alerts_on",
)  # fmt: skip


def user_id_for(phone: str) -> str:
    return f"usr_{stable_hash('phone:' + phone, 20)}"


def mask(phone: str | None) -> str:
    return f"{phone[:3]} ••••• {phone[-4:]}" if phone and len(phone) > 7 else "hidden"


def blank(uid: str) -> Doc:
    return {"id": uid, "user_id": uid, "role": "farmer", "language": "en-IN", "onboarded": False, "status": "active"}


async def ensure(store: DocumentStore, phone: str) -> Doc:
    uid = user_id_for(phone)
    return await store.get("users", uid) or await store.put("users", {**blank(uid), "phone": phone})


async def update(store: DocumentStore, user: Doc, changes: dict[str, Any]) -> Doc:
    clean = {key: value for key, value in changes.items() if key in PROFILE_FIELDS and value is not None}
    if not clean:
        return user
    user.update(clean)
    return await store.put("users", {**user})


def public(user: Doc) -> Doc:
    return {
        "id": user["id"],
        "phone": mask(user["phone"]) if user.get("phone") else None,
        "username": user.get("username"),
        **{key: user.get(key) for key in PROFILE_FIELDS},
    }

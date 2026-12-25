import asyncio
import base64
import hashlib
import secrets

from app.core.ids import stable_hash
from app.services import users
from app.store import Doc, DocumentStore

CREDENTIALS = "credentials"
USERNAME = r"^[a-z][a-z0-9_.]{2,29}$"
SCRYPT = {"n": 2**15, "r": 8, "p": 3, "maxmem": 64 * 1024 * 1024, "dklen": 32}
HASHING = asyncio.Semaphore(2)


class UsernameTaken(ValueError):
    pass


class WrongPassword(ValueError):
    pass


def normalize_username(raw: str) -> str:
    return raw.strip().lower()


def _key(username: str) -> str:
    return stable_hash("username:" + username, 40)


async def _digest(password: str, salt: bytes) -> bytes:
    async with HASHING:
        return await asyncio.to_thread(hashlib.scrypt, password.encode(), salt=salt, **SCRYPT)


async def _hashed(password: str) -> Doc:
    salt = secrets.token_bytes(16)
    digest = await _digest(password, salt)
    return {"salt": base64.b64encode(salt).decode(), "hash": base64.b64encode(digest).decode()}


async def _matches(record: Doc | None, password: str) -> bool:
    salt = base64.b64decode(record["salt"]) if record else bytes(16)
    expected = base64.b64decode(record["hash"]) if record else bytes(32)
    digest = await _digest(password, salt)
    return secrets.compare_digest(digest, expected) and record is not None


async def sign_up(store: DocumentStore, username: str, password: str, language: str) -> Doc:
    uid = f"usr_{secrets.token_hex(10)}"
    record = {"id": _key(username), "user_id": uid, "username": username, **await _hashed(password)}
    user = await store.put("users", {**users.blank(uid), "username": username, "language": language})
    if not await store.create_if_missing(CREDENTIALS, record):
        await store.delete("users", uid)
        raise UsernameTaken
    return user


async def sign_in(store: DocumentStore, username: str | None, password: str) -> Doc | None:
    record = await store.get(CREDENTIALS, _key(username)) if username else None
    if not await _matches(record, password) or record is None:
        return None
    return await store.get("users", record["user_id"])


async def assign(store: DocumentStore, user: Doc, username: str, password: str, current: str) -> Doc:
    previous = user.get("username")
    if previous:
        record = await store.get(CREDENTIALS, _key(previous))
        if not await _matches(record, current):
            raise WrongPassword
    entry = {"id": _key(username), "user_id": user["id"], "username": username, **await _hashed(password)}
    if previous == username:
        await store.put(CREDENTIALS, entry)
        return user
    if not await store.create_if_missing(CREDENTIALS, entry):
        raise UsernameTaken
    updated = await store.put("users", {**user, "username": username})
    if previous:
        await store.delete(CREDENTIALS, _key(previous))
    return updated

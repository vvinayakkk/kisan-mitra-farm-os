"""Push messages through Firebase Cloud Messaging, using the Cloud Run service identity."""

import logging

import httpx

from app.core.http import client
from app.core.identity import access_token
from app.core.ids import stable_hash
from app.services.container import Container
from app.store import Doc

log = logging.getLogger("kisanmitra.push")


async def register(c: Container, user: Doc, token: str) -> None:
    doc = {"id": f"dev_{stable_hash(token, 24)}", "user_id": user["id"], "status": "active", "token": token}
    await c.store.put("devices", doc)


async def send(c: Container, user_id: str, title: str, body: str, screen: str) -> int:
    if not c.settings.push_enabled:
        return 0
    sent = 0
    for device in await c.store.find("devices", user_id=user_id, limit=5):
        message = {
            "token": device["token"],
            "notification": {"title": title[:80], "body": body[:180]},
            "data": {"screen": screen},
            "android": {"priority": "HIGH"},
        }
        try:
            response = await client().post(
                f"https://fcm.googleapis.com/v1/projects/{c.settings.firebase_project_id}/messages:send",
                json={"message": message},
                headers={"Authorization": f"Bearer {await access_token()}"},
                timeout=6,
            )
        except httpx.HTTPError as error:
            log.warning("push failed: %s", type(error).__name__)
            continue
        if response.status_code == 200:
            sent += 1
        elif response.status_code == 404:
            await c.store.delete("devices", device["id"])
        else:
            log.warning("push rejected: %s", response.status_code)
    return sent

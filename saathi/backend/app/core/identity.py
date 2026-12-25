"""Access token of the Cloud Run service itself."""

import time

from app.core.http import client

IDENTITY = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
_token: tuple[str, float] = ("", 0.0)


async def access_token() -> str:
    global _token
    if time.time() < _token[1]:
        return _token[0]
    response = await client().get(IDENTITY, headers={"Metadata-Flavor": "Google"}, timeout=3)
    response.raise_for_status()
    data = response.json()
    _token = (data["access_token"], time.time() + data["expires_in"] - 120)
    return _token[0]

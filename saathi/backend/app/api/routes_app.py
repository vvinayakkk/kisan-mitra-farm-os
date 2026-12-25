import hashlib
import time
from pathlib import Path

import httpx
from fastapi import APIRouter

from app.api.deps import ContainerDep
from app.core.http import client

router = APIRouter(prefix="/v1/app", tags=["app"])

_manifest: dict[str, object] = {}
_manifest_expiry = 0.0


def web_build(static_dir: str) -> str:
    index = Path(static_dir) / "index.html"
    return hashlib.sha256(index.read_bytes()).hexdigest()[:12] if index.exists() else "dev"


async def apk_manifest(url: str) -> dict[str, object]:
    global _manifest, _manifest_expiry
    if not url:
        return {}
    if time.monotonic() < _manifest_expiry:
        return _manifest
    try:
        response = await client().get(url, timeout=4.0)
        _manifest = response.json() if response.status_code == 200 else _manifest
    except (httpx.HTTPError, ValueError):
        pass
    _manifest_expiry = time.monotonic() + 300
    return _manifest


@router.get("/version")
async def version(c: ContainerDep) -> dict[str, object]:
    return {"build": web_build(c.settings.static_dir), "apk": await apk_manifest(c.settings.apk_manifest_url)}

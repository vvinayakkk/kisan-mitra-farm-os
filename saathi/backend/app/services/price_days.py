"""One saved file of mandi prices per day.

data.gov.in refuses the shared Cloud Run addresses of some regions, so a job in a region it accepts saves the day here
and the app reads it. Run the job with: python -m app.services.price_days
"""

import asyncio
import gzip
import logging
from urllib.parse import quote

import orjson

from app.config import get_settings
from app.core import http
from app.core.clock import today
from app.core.identity import access_token
from app.store import Doc

STORAGE = "https://storage.googleapis.com"
KEPT_DAYS = 120


class PriceDays:
    def __init__(self, bucket: str) -> None:
        self.bucket = bucket

    async def _call(self, method: str, url: str, **options: object) -> bytes:
        headers = {"Authorization": f"Bearer {await access_token()}"}
        response = await http.client().request(method, url, headers=headers, timeout=30, **options)
        response.raise_for_status()
        return response.content

    async def names(self, after: str) -> dict[str, str]:
        """Saved days newer than the given one, each with the version of its file."""
        url = f"{STORAGE}/storage/v1/b/{self.bucket}/o"
        query = {"prefix": "days/", "startOffset": f"days/{after}", "fields": "items(name,generation)"}
        items = orjson.loads(await self._call("GET", url, params=query)).get("items") or []
        return {item["name"]: item["generation"] for item in items[-KEPT_DAYS:]}

    async def load(self, name: str) -> list[Doc]:
        url = f"{STORAGE}/storage/v1/b/{self.bucket}/o/{quote(name, safe='')}"
        return orjson.loads(gzip.decompress(await self._call("GET", url, params={"alt": "media"})))

    async def save(self, day: str, rows: list[Doc]) -> None:
        url = f"{STORAGE}/upload/storage/v1/b/{self.bucket}/o"
        query = {"uploadType": "media", "name": f"days/{day}.json.gz"}
        await self._call("POST", url, params=query, content=gzip.compress(orjson.dumps(rows)))


async def main() -> None:
    from app.services.market import Market

    settings = get_settings()
    rows = await Market(settings.datagov_api_key).download()
    if not rows:
        raise SystemExit("no prices came back")
    await PriceDays(settings.price_bucket).save(today().isoformat(), rows)
    logging.info("saved %d prices for %s", len(rows), today())
    await http.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    asyncio.run(main())

"""Mandi prices. History ships as a read-only SQLite file; today's quotes are refreshed from data.gov.in."""

import asyncio
import logging
import re
import sqlite3
import struct
import time
import zlib
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import median

import httpx

from app.core.clock import today
from app.core.http import client
from app.domain import crops, geo
from app.services.price_days import PriceDays
from app.store import Doc

log = logging.getLogger("kisanmitra.market")
EPOCH = date(2020, 1, 1)
POINT = struct.Struct("<HIII")
CURRENT = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
SOURCE = {"name": "AGMARKNET, data.gov.in", "url": "https://agmarknet.gov.in/"}
AGENT = {"User-Agent": "kisan-mitra/1.0"}
REFRESH_SECONDS = 3 * 3600
SAVED_SECONDS = 600
RECENT_DAYS = 10
STALE_DAYS = 2
TRUCK_RATE = 2.0
LOADING = 25.0


def _day(number: int) -> str:
    return (EPOCH + timedelta(days=number)).isoformat()


def _number(day: date) -> int:
    return (day - EPOCH).days


class Market:
    def __init__(self, api_key: str = "", path: Path | None = None, days: PriceDays | None = None) -> None:
        self._key = api_key
        self._days = days
        self._loaded: dict[str, str] = {}
        self._path = path or Path(__file__).parent.parent / "data" / "market.db"
        self._db: sqlite3.Connection | None = None
        self.markets: dict[int, Doc] = {}
        self._market_ids: dict[tuple[str, str, str], int] = {}
        self._crop_ids: dict[str, int] = {}
        self._crop_names: dict[int, str] = {}
        self._latest: dict[int, list[Doc]] = {}
        self._live: dict[tuple[int, int], dict[int, tuple[int, int, int, int]]] = {}
        self._varieties: dict[tuple[int, int], list[Doc]] = {}
        self._fetched = 0.0
        self._lock = asyncio.Lock()
        self._as_of = ""
        self.meta: dict[str, str] = {}
        if self._path.exists():
            self._open()

    def _open(self) -> None:
        db = sqlite3.connect(f"file:{self._path}?mode=ro&immutable=1", uri=True, check_same_thread=False)
        self._db = db
        self.meta = dict(db.execute("select key, value from meta"))
        for row in db.execute("select id, state, district, name, lat, lon, exact from market"):
            market = dict(zip(("id", "state", "district", "name", "lat", "lon", "exact"), row, strict=True))
            own = None if market["exact"] else geo.mandi_places().get(geo.mandi_key(row[1], row[2], row[3]))
            if own:
                market.update(lat=own[0], lon=own[1], exact=1)
            self.markets[row[0]] = market
            self._market_ids[(row[1], row[2], row[3])] = row[0]
        for index, name in db.execute("select id, name from crop"):
            self._crop_ids[name] = index
            self._crop_names[index] = name

    @property
    def ready(self) -> bool:
        return self._db is not None

    def freshness(self) -> Doc:
        return {"as_of": self._as_of or self._last_built(), "live": bool(self._fetched), "rows": self.meta.get("rows")}

    def _last_built(self) -> str:
        last = self.meta.get("last", "")
        return f"{last[:4]}-{last[4:6]}-{last[6:]}" if last else ""

    async def refresh(self, force: bool = False) -> int:
        """Pull today's quotes. Safe to call often; does nothing while the last pull is still fresh."""
        if not (self._key or self._days) or (not force and time.time() - self._fetched < REFRESH_SECONDS):
            return 0
        async with self._lock:
            if not force and time.time() - self._fetched < REFRESH_SECONDS:
                return 0
            if self._days:
                rows = await self._saved(self._days)
                self._fetched = time.time() - REFRESH_SECONDS + SAVED_SECONDS
                return rows
            rows = await self.download()
            self._absorb(rows)
            self._fetched = time.time()
            return len(rows)

    async def _saved(self, days: PriceDays) -> int:
        """Read the day files that are new or changed since the last look, oldest first."""
        names = await days.names(self._last_built())
        fresh = sorted(name for name, version in names.items() if self._loaded.get(name) != version)
        count = 0
        for name in fresh:
            rows = await days.load(name)
            self._absorb(rows)
            self._loaded[name] = names[name]
            count += len(rows)
        return count

    async def download(self) -> list[Doc]:
        """Every quote data.gov.in has for today. Fails when a page is missing, so a partial day is never saved."""
        first = await self._page(0)
        total = int(first.get("total") or 0)
        gate = asyncio.Semaphore(4)

        async def rest(offset: int) -> list[Doc]:
            async with gate:
                return (await self._page(offset)).get("records") or []

        pages = await asyncio.gather(*(rest(offset) for offset in range(1000, total, 1000)))
        rows = [*(first.get("records") or []), *(row for page in pages for row in page)]
        log.info("live prices rows=%d of %d", len(rows), total)
        return rows

    async def _page(self, offset: int) -> Doc:
        query = {"api-key": self._key, "format": "json", "limit": 1000, "offset": offset}
        cause = ""
        for attempt in range(3):
            try:
                response = await client().get(CURRENT, params=query, headers=AGENT, timeout=25)
                if response.status_code == 200:
                    return response.json()
                cause = f"status {response.status_code}"
            except (httpx.HTTPError, ValueError) as error:
                cause = type(error).__name__
            await asyncio.sleep(1 + attempt)
        raise RuntimeError(f"live price page failed: {cause}")

    def _absorb(self, rows: list[Doc]) -> None:
        grouped: dict[tuple[int, int, int], list[tuple[int, int, int]]] = defaultdict(list)
        varieties: dict[tuple[int, int], list[Doc]] = defaultdict(list)
        for row in rows:
            try:
                day = _number(datetime.strptime(row["arrival_date"], "%d/%m/%Y").date())
                low, high, modal = (round(float(row[key] or 0)) for key in ("min_price", "max_price", "modal_price"))
            except (KeyError, ValueError, TypeError):
                continue
            if modal <= 0 or not 0 <= day <= _number(today()):
                continue
            crop = self._crop_ids.setdefault(row["commodity"], len(self._crop_ids) + 1)
            self._crop_names[crop] = row["commodity"]
            market = self._market(row["state"], row["district"], " ".join(row["market"].split()))
            grouped[(crop, market, day)].append((min(low or modal, modal), max(high or modal, modal), modal))
            varieties[(crop, market)].append(
                {"variety": row.get("variety"), "grade": row.get("grade"), "min": low, "max": high, "modal": modal}
            )
        for (crop, market, day), values in grouped.items():
            modal = round(median(value[2] for value in values))
            point = (day, min(v[0] for v in values), max(v[1] for v in values), modal)
            self._live.setdefault((crop, market), {})[day] = point
        self._varieties.update(varieties)
        self._latest.clear()
        if grouped:
            self._as_of = max(self._as_of, _day(max(key[2] for key in grouped)))

    def _market(self, state: str, district: str, name: str) -> int:
        key = (state, district, name)
        if key in self._market_ids:
            return self._market_ids[key]
        index = max(self.markets, default=0) + 1
        own = geo.mandi_places().get(geo.mandi_key(*key))
        spot = geo.town(district)
        lat, lon = own or ((spot[1], spot[2]) if spot else (None, None))
        self.markets[index] = {
            "id": index, "state": state, "district": district, "name": name, "lat": lat, "lon": lon,
            "exact": int(bool(own)),
        }  # fmt: skip
        self._market_ids[key] = index
        return index

    def _ids(self, crop: str) -> list[int]:
        """The main commodity only: mixing paddy with rice or gram with dal would spoil the price line."""
        names = crops.BY_ID[crop]["agmarknet"] if crop in crops.BY_ID else [crop]
        return [self._crop_ids[name] for name in names if name in self._crop_ids][:1]

    def _crop_quotes(self, crop_id: int) -> list[Doc]:
        """Latest quote and week-ago price for every mandi that traded this crop recently."""
        if crop_id in self._latest:
            return self._latest[crop_id]
        oldest = _number(today()) - 45
        rows: dict[int, list[tuple[int, int, int, int]]] = {}
        if self._db:
            query = "select market, data from series where crop=? and last_day>=?"
            for market, data in self._db.execute(query, (crop_id, oldest)):
                rows[market] = list(POINT.iter_unpack(zlib.decompress(data)))[-40:]
        for (crop, market), points in self._live.items():
            if crop == crop_id:
                merged = {point[0]: point for point in rows.get(market, [])} | points
                rows[market] = sorted(merged.values())[-40:]
        quotes = []
        for market, points in rows.items():
            day, low, high, modal = points[-1]
            before = [point[3] for point in points[:-1] if 5 <= day - point[0] <= 12]
            quotes.append(
                {
                    "market_id": market, "crop_id": crop_id, "commodity": self._crop_names[crop_id], "day": _day(day),
                    "min": low, "max": high, "modal": modal,
                    "week": round(100 * (modal / median(before) - 1), 1) if before else None,
                    "spark": [point[3] for point in points[-14:]],
                    **{key: self.markets[market][key] for key in ("name", "district", "state", "lat", "lon", "exact")},
                }
            )  # fmt: skip
        self._latest[crop_id] = quotes
        return quotes

    def quotes(
        self, crop: str, *, near: tuple[float, float] | None = None, state: str = "", place: str = "",
        limit: int = 20, days: int = RECENT_DAYS, sort: str = "near", rate: float = TRUCK_RATE,
    ) -> list[Doc]:  # fmt: skip
        oldest = (today() - timedelta(days=days)).isoformat()
        wanted = geo.plain(place)
        whole = re.compile(rf"\b{re.escape(wanted)}\b") if wanted else None
        ranks: dict[int, int] = {}
        best: dict[int, Doc] = {}
        for crop_id in self._ids(crop):
            for quote in self._crop_quotes(crop_id):
                if quote["day"] < oldest or (state and quote["state"] != state):
                    continue
                if wanted and wanted not in geo.plain(f"{quote['name']} {quote['district']} {quote['state']}"):
                    continue
                if whole:
                    parts = (quote["name"], quote["district"], quote["state"])
                    ranks[quote["market_id"]] = next(
                        (i for i, part in enumerate(parts) if whole.search(geo.plain(part))), 3
                    )
                known = best.get(quote["market_id"])
                if not known or quote["day"] > known["day"]:
                    best[quote["market_id"]] = quote
        found = []
        if ranks:
            # "Pune" is the mandi of that name, then its district; "Kalyan" is Kalyanpur only when nothing else fits.
            closest = min(ranks.values())
            best = {key: quote for key, quote in best.items() if ranks[key] == closest}
        for quote in best.values():
            item = {**quote}
            if near and quote["lat"] is not None:
                km = geo.distance_km(near, (quote["lat"], quote["lon"]))
                item["km"] = round(km * 1.25)
                item["transport"] = round(item["km"] * rate + LOADING)
                item["net"] = quote["modal"] - item["transport"]
            found.append(item)
        keys = {
            "near": lambda q: q.get("km", 10**6),
            "net": lambda q: -q.get("net", -(10**6)),
            "high": lambda q: -q["modal"],
            "low": lambda q: q["modal"],
            "rise": lambda q: -(q["week"] if q["week"] is not None else -999),
        }
        return sorted(found, key=keys.get(sort, keys["near"]))[:limit]

    def history(self, crop: str, *, market: int | None = None, state: str = "", days: int = 365) -> list[Doc]:
        if not self._db:
            return []
        since = _number(today()) - days
        merged: dict[int, tuple[int, int, int, int]] = {}
        for crop_id in self._ids(crop):
            if market:
                row = self._db.execute(
                    "select data from series where crop=? and market=?", (crop_id, market)
                ).fetchone()
            else:
                row = self._db.execute(
                    "select data from state_series where crop=? and state=?", (crop_id, state)
                ).fetchone()
            points = list(POINT.iter_unpack(zlib.decompress(row[0]))) if row else []
            for point in points:
                if point[0] >= since:
                    merged.setdefault(point[0], point)
            built = max(merged, default=since - 1)
            live = self._live.get((crop_id, market), {}).values() if market else self._state_days(crop_id, state)
            merged |= {point[0]: point for point in live if point[0] >= built}
        return [
            {"day": _day(day), "min": low, "max": high, "modal": modal}
            for day, low, high, modal in sorted(merged.values())
        ]

    def _state_days(self, crop_id: int, state: str) -> list[tuple[int, int, int, int]]:
        """One price line for a state, from the days when at least three mandis traded."""
        prices: dict[int, list[int]] = defaultdict(list)
        for (crop, market), points in self._live.items():
            if crop == crop_id and (not state or self.markets[market]["state"] == state):
                for day, _, _, modal in points.values():
                    prices[day].append(modal)
        return [
            (day, row[len(row) // 10], row[min(len(row) - 1, len(row) * 9 // 10)], round(median(row)))
            for day, row in ((day, sorted(found)) for day, found in prices.items())
            if len(row) >= 3
        ]

    def varieties(self, crop: str, market: int) -> list[Doc]:
        return [row for crop_id in self._ids(crop) for row in self._varieties.get((crop_id, market), [])]

    def outlook(self, crop: str, near: tuple[float, float] | None, state: str, rate: float = TRUCK_RATE) -> Doc | None:
        """Best mandi after transport plus a sell-or-hold reading taken only from past prices."""
        nearby = [q for q in self.quotes(crop, near=near, limit=400, rate=rate) if q.get("km", 0) <= 250]
        pool = (
            nearby or self.quotes(crop, state=state, limit=60, sort="high") or self.quotes(crop, limit=60, sort="high")
        )
        if not pool:
            return None
        middle = median(q["modal"] for q in pool)
        usual = date.fromisoformat(sorted(q["day"] for q in pool)[len(pool) // 2])
        for quote in pool:
            quote["old"] = (usual - date.fromisoformat(quote["day"])).days > STALE_DAYS
            quote["odd"] = len(pool) > 3 and not middle / 1.6 <= quote["modal"] <= middle * 1.6
        ranked = sorted(pool, key=lambda q: (q["odd"] or q["old"], -q.get("net", q["modal"])))
        closest = pool[0]
        line = self.history(crop, state=pool[0]["state"], days=400) or self.history(crop, days=400)
        prices = [point["modal"] for point in line]
        now = median(prices[-5:]) if prices else closest["modal"]
        month = [p["modal"] for p in line if (today() - date.fromisoformat(p["day"])).days in range(25, 38)]
        year = prices[-300:] or [now]
        rank = round(100 * sum(price <= now for price in year) / len(year))
        change = round(100 * (now / median(month) - 1), 1) if month else None
        ahead = self._last_year_move(line)
        score = (1 if (ahead or 0) > 4 else -1 if (ahead or 0) < -4 else 0) + (
            1 if rank < 35 else -1 if rank > 75 else 0
        )
        score += 1 if (change or 0) > 5 else -1 if (change or 0) < -5 else 0
        minimum = crops.msp(crop)
        return {
            "crop": crop,
            "best": ranked[0],
            "nearest": closest,
            "options": ranked[:6],
            "now": round(now),
            "month_change": change,
            "rank": rank,
            "year_low": min(year),
            "year_high": max(year),
            "last_year_next_month": ahead,
            "advice": "hold" if score >= 2 else "sell" if score <= -1 else "watch",
            "msp": minimum,
            "history": line[-180:],
            "source": SOURCE,
            "as_of": closest["day"],
        }

    @staticmethod
    def _last_year_move(line: list[Doc]) -> float | None:
        start, end = [], []
        for point in line:
            gap = (today() - date.fromisoformat(point["day"])).days
            if 358 <= gap <= 372:
                start.append(point["modal"])
            if 328 <= gap <= 342:
                end.append(point["modal"])
        return round(100 * (median(end) / median(start) - 1), 1) if start and end else None

    def board(self, near: tuple[float, float] | None, state: str, chosen: list[str]) -> list[Doc]:
        """Ticker rows for the market page: chosen crops first, then the most traded ones."""
        rows = []
        for crop in dict.fromkeys([*chosen, *crops.BY_ID]):
            found = self.quotes(crop, near=near, state="" if near else state, limit=1)
            line = self.history(crop, state=state, days=45) or self.history(crop, days=45)
            if not line:
                continue
            prices = [point["modal"] for point in line]
            earlier = [p["modal"] for p in line[:-1] if 5 <= (_gap(line[-1]["day"], p["day"])) <= 10]
            rows.append(
                {
                    "crop": crop,
                    "price": prices[-1],
                    "day": line[-1]["day"],
                    "week": round(100 * (prices[-1] / median(earlier) - 1), 1) if earlier else 0,
                    "spark": prices[-24:],
                    "near": found[0] if found else None,
                    "category": crops.BY_ID[crop]["category"],
                    "msp": (crops.msp(crop) or {}).get("price"),
                }
            )
        return rows


def _gap(later: str, earlier: str) -> int:
    return (date.fromisoformat(later) - date.fromisoformat(earlier)).days

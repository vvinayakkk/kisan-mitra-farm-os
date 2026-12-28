import asyncio
import json
import secrets
from collections import Counter
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Header, HTTPException, Path, Query
from pydantic import BaseModel, Field

from app.agent import tools
from app.api.deps import ContainerDep, UserDep
from app.core.clock import iso_now, today
from app.domain import crops
from app.services import doctor, exchange, farm, forms, land, push, schemes, users, weather
from app.services.life import trucks
from app.store import Doc

router = APIRouter(prefix="/v1", tags=["farm"])
OWNED = (
    "fields",
    "crops",
    "tasks",
    "entries",
    "alerts",
    "forms",
    "scans",
    "cards",
    "messages",
    "kept",
    "photos",
    "satellite",
    "devices",
)


class Point(BaseModel):
    lat: float
    lon: float


class Boundary(BaseModel):
    points: list[Point] = Field(min_length=3, max_length=60)
    name: str = Field("", max_length=40)


class FormValues(BaseModel):
    values: dict[str, str]


class OfferBody(BaseModel):
    text: str = Field("", max_length=300)
    price: float | None = None


class Kept(BaseModel):
    value: Doc


class TaskChange(BaseModel):
    day: date | None = None
    time: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    title: str | None = Field(None, min_length=2, max_length=120)
    status: Literal["open", "dropped"] | None = None


class CropChange(BaseModel):
    sown: date | None = None
    acres: float | None = Field(None, gt=0, le=10000)
    status: Literal["growing", "harvested"] | None = None


class AlertChange(BaseModel):
    price: float | None = Field(None, gt=0, le=10_000_000)
    direction: Literal["above", "below"] | None = None
    status: Literal["active", "paused"] | None = None


class Device(BaseModel):
    token: str = Field(min_length=20, max_length=400)


@router.get("/home")
async def home(user: UserDep, c: ContainerDep) -> Doc:
    snap, sky, waiting, inbox = await asyncio.gather(
        farm.snapshot(c.store, user),
        weather.forecast(user["lat"], user["lon"]) if user.get("lat") else _nothing(),
        c.store.find("cards", user_id=user["id"], status="waiting", limit=5),
        exchange.inbox(c.store, user),
    )
    for field in snap["fields"]:
        if not field.get("soil") and (late := land.known_soil(field["lat"], field["lon"])):
            field["soil"] = late
            await c.store.put("fields", field)
    grown = snap["crops"][0] if snap["crops"] else None
    acres = float((grown or {}).get("acres") or user.get("land_acres") or 1)
    return {
        "profile": users.public(user),
        **{key: snap[key] for key in ("fields", "crops", "tasks", "alerts")},
        "entries": snap["entries"][:100],
        "ledger": farm.ledger(snap["entries"]),
        "weather": sky,
        "water": weather.irrigation(sky, grown["kc"] if grown else 0.9, acres) if sky else None,
        "waiting": waiting,
        "offers": inbox,
        "hits": hits(c, user, snap["alerts"]),
        "prices": c.market.freshness(),
        "today": today().isoformat(),
    }


async def _nothing() -> None:
    return None


def hits(c: ContainerDep, user: Doc, alerts: list[Doc]) -> list[Doc]:
    """Alerts whose price has been reached at the nearest mandi."""
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    found = []
    for alert in alerts:
        quote = next(iter(c.market.quotes(alert["crop"], near=here, state=user.get("state") or "", limit=1)), None)
        if quote and ((quote["modal"] >= alert["price"]) == (alert["direction"] == "above")):
            found.append({**alert, "quote": quote})
    return found


@router.get("/crops")
async def crop_list() -> list[Doc]:
    return [{**crop, "msp": crops.msp(crop["id"])} for crop in crops.CROPS]


@router.get("/weather")
async def sky(user: UserDep, lat: float | None = None, lon: float | None = None) -> Doc:
    spot = (lat, lon) if lat is not None and lon is not None else (user.get("lat"), user.get("lon"))
    data = await weather.forecast(*spot) if spot[0] is not None else None
    if not data:
        raise HTTPException(503, "Weather is not available right now")
    return data


@router.get("/land/find")
async def find_place(user: UserDep, q: str = Query(min_length=3, max_length=80)) -> Doc:
    found = await land.find(q.strip())
    if not found:
        raise HTTPException(404, "Place not found")
    return found


@router.get("/land/warm")
async def warm_place(
    user: UserDep, lat: float = Query(ge=6, le=38), lon: float = Query(ge=67, le=98)
) -> dict[str, bool]:
    await land.warm(lat, lon)
    return {"ok": True}


@router.post("/land/survey")
async def survey(body: Boundary, user: UserDep, c: ContainerDep) -> Doc:
    return await land.survey(c.market, _points(body))


@router.post("/fields", status_code=201)
async def add_field(body: Boundary, user: UserDep, c: ContainerDep) -> Doc:
    points = _points(body)
    found = await land.survey(c.market, points)
    before = await c.store.find("fields", user_id=user["id"], limit=20)
    name = body.name.strip() or f"Field {len(before) + 1}"
    saved = await farm.add_field(c.store, user, name, [point.model_dump() for point in body.points], found)
    place = found["place"] or {}
    first = {} if before else {key: place.get(key) for key in ("village", "district", "state")}
    acres = round(sum(field.get("acres") or 0 for field in before) + found["acres"], 2)
    changes = {**first, "land_acres": acres, "onboarded": True}
    if not before:
        changes |= {"lat": found["lat"], "lon": found["lon"]}
    await users.update(c.store, user, {key: value for key, value in changes.items() if value not in ("", None)})
    return {"field": saved, "survey": found, "profile": users.public(user)}


def _points(body: Boundary) -> list[tuple[float, float]]:
    try:
        return farm.points_of([point.model_dump() for point in body.points])
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


KEPT_LIMIT = 200


def _kept_id(user: Doc, kind: str, key: str) -> str:
    return f"kpt_{user['id']}_{kind}_{key}"


@router.get("/kept/{kind}")
async def kept(kind: str, user: UserDep, c: ContainerDep) -> list[Doc]:
    """Small things a screen keeps for the farmer: papers, dues, land marks, plans."""
    rows = await c.store.find("kept", user_id=user["id"], limit=500)
    rows.sort(key=lambda row: row.get("at") or "")
    return [{**row["value"], "key": row["key"], "at": row.get("at")} for row in rows if row["kind"] == kind]


@router.put("/kept/{kind}/{key}")
async def keep(
    body: Kept,
    user: UserDep,
    c: ContainerDep,
    kind: str = Path(pattern=r"^[a-z_]{2,20}$"),
    key: str = Path(pattern=r"^[\w-]{1,60}$"),
) -> dict[str, bool]:
    if len(json.dumps(body.value)) > 24000:
        raise HTTPException(413, "Too much to keep")
    rows = await c.store.find("kept", user_id=user["id"], limit=500)
    if sum(row["kind"] == kind and row["key"] != key for row in rows) >= KEPT_LIMIT:
        raise HTTPException(409, "Too many saved")
    doc = {"id": _kept_id(user, kind, key), "user_id": user["id"], "kind": kind, "key": key, "value": body.value}
    await c.store.put("kept", {**doc, "at": iso_now()})
    return {"ok": True}


@router.delete("/kept/{kind}/{key}")
async def let_go(kind: str, key: str, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    await c.store.delete("kept", _kept_id(user, kind, key))
    return {"ok": True}


@router.delete("/{collection}/{doc_id}")
async def remove(collection: str, doc_id: str, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    if collection not in (*OWNED[:7], "listings"):
        raise HTTPException(404, "Not found")
    doc = await c.store.get(collection, doc_id)
    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Not found")
    if collection == "crops":
        for task in await c.store.find("tasks", user_id=user["id"], status="open", limit=400):
            if task.get("crop_id") == doc_id:
                await c.store.delete("tasks", task["id"])
    await c.store.delete(collection, doc_id)
    return {"ok": True}


async def _own(c: ContainerDep, user: Doc, collection: str, doc_id: str) -> Doc:
    doc = await c.store.get(collection, doc_id)
    if not doc or doc["user_id"] != user["id"]:
        raise HTTPException(404, "Not found")
    return doc


@router.put("/tasks/{task_id}")
async def change_task(task_id: str, body: TaskChange, user: UserDep, c: ContainerDep) -> Doc:
    """Move, rename, put away or bring back one piece of work."""
    task = await _own(c, user, "tasks", task_id)
    return await c.store.put("tasks", {**task, **body.model_dump(mode="json", exclude_none=True)})


async def _plan_again(c: ContainerDep, user: Doc, crop: Doc) -> int:
    """Lay the crop's open work out again from its sowing date. Work already done is not asked twice."""
    done: Counter[str] = Counter()
    for task in await c.store.find("tasks", user_id=user["id"], limit=1000):
        if task.get("crop_id") != crop["id"] or not task.get("plan"):
            continue
        if task["status"] in ("done", "dropped"):
            done[task["title"]] += 1
        else:
            await c.store.delete("tasks", task["id"])
    begin, count = date.fromisoformat(crop["sown"]), 0
    for stage in crops.BY_ID[crop["crop"]]["stages"]:
        for index, work in enumerate(stage["work"][:3]):
            day = begin + timedelta(days=index * max(1, stage["days"] // 3))
            if done[work]:
                done[work] -= 1
            elif day >= today():
                count += 1
                await farm.add_task(c.store, user, work, day, "07:00", crop=crop["crop"], crop_id=crop["id"], plan=True)
        begin += timedelta(days=stage["days"])
    return count


@router.get("/crops/past")
async def past_crops(user: UserDep, c: ContainerDep) -> list[Doc]:
    rows = await c.store.find("crops", user_id=user["id"], status="harvested", limit=50)
    return sorted(rows, key=lambda row: row.get("finished") or "", reverse=True)


@router.put("/crops/{crop_id}")
async def change_crop(crop_id: str, body: CropChange, user: UserDep, c: ContainerDep) -> Doc:
    """Correct the sowing date or size, close the crop after harvest, or open it again."""
    crop = await _own(c, user, "crops", crop_id)
    changes = body.model_dump(mode="json", exclude_none=True)
    if changes.get("status") == "harvested":
        changes["finished"] = today().isoformat()
        for task in await c.store.find("tasks", user_id=user["id"], status="open", limit=400):
            if task.get("crop_id") == crop_id:
                await c.store.put("tasks", {**task, "status": "held"})
    changed = await c.store.put("crops", {**crop, **changes})
    tasks = 0
    if changes.get("status") == "growing":
        for task in await c.store.find("tasks", user_id=user["id"], status="held", limit=400):
            if task.get("crop_id") == crop_id:
                tasks += 1
                await c.store.put("tasks", {**task, "status": "open"})
    if changes.get("sown") and changes["sown"] != crop["sown"] and changed["status"] == "growing":
        tasks = await _plan_again(c, user, changed)
    return {**changed, "tasks": tasks}


@router.get("/alerts")
async def alert_list(user: UserDep, c: ContainerDep) -> list[Doc]:
    """Every price alert, paused ones too, with today's price at the nearest mandi."""
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    rows = await c.store.find("alerts", user_id=user["id"], limit=60)
    found = []
    for row in sorted(rows, key=lambda row: row.get("created_at", ""), reverse=True):
        quote = next(iter(c.market.quotes(row["crop"], near=here, state=user.get("state") or "", limit=1)), None)
        reached = bool(quote) and ((quote["modal"] >= row["price"]) == (row["direction"] == "above"))
        found.append({**row, "now": quote, "reached": reached})
    return found


@router.put("/alerts/{alert_id}")
async def change_alert(alert_id: str, body: AlertChange, user: UserDep, c: ContainerDep) -> Doc:
    alert = await _own(c, user, "alerts", alert_id)
    return await c.store.put("alerts", {**alert, **body.model_dump(exclude_none=True)})


@router.post("/tasks/{task_id}/{step}")
async def task_step(task_id: str, step: str, user: UserDep, c: ContainerDep) -> Doc:
    task = await c.store.get("tasks", task_id)
    if not task or task["user_id"] != user["id"]:
        raise HTTPException(404, "Not found")
    if step == "done":
        entry = await farm.finish_task(c.store, user, task)
        return {"ok": True, "entry": entry["id"]}
    elif step == "later":
        moved = max(date.fromisoformat(task["day"]), today()) + timedelta(days=1)
        await c.store.put("tasks", {**task, "day": moved.isoformat()})
    else:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@router.get("/schemes")
async def scheme_list(user: UserDep, category: str = "", q: str = "") -> Doc:
    return {"rows": schemes.listing(user, category, q), "helplines": schemes.CONTACTS}


@router.get("/forms")
async def form_list(user: UserDep, c: ContainerDep) -> list[Doc]:
    saved = {row["form"]: row for row in await c.store.find("forms", user_id=user["id"], limit=30)}
    snap = await farm.snapshot(c.store, user)
    return [
        {
            **forms.view(key, (saved.get(key) or {}).get("values") or forms.prefill(key, user, snap)),
            "saved": key in saved,
        }
        for key in forms.FORMS
    ]


@router.put("/forms/{form}")
async def save_form(form: str, body: FormValues, user: UserDep, c: ContainerDep) -> Doc:
    if form not in forms.FORMS:
        raise HTTPException(404, "No such form")
    values = {k: v for k, v in forms.fill(form, {}, dict(body.values)).items()}
    await c.store.put(
        "forms",
        {"id": f"frm_{user['id']}_{form}", "user_id": user["id"], "form": form, "values": values, "status": "draft"},
    )
    return forms.view(form, values)


@router.get("/doctor")
async def doctor_home(user: UserDep, c: ContainerDep) -> Doc:
    mine = await c.store.find("scans", user_id=user["id"], limit=20)
    known = [(scan, doctor.BY_ID.get(scan.get("care_id") or "")) for scan in mine]
    return {
        "scans": [{**scan, "care": doctor.cited(care, scan.get("crop")) if care else None} for scan, care in known],
        "nearby": await doctor.nearby(c.store, user),
        "library": doctor.DISEASES,
    }


# ---- farmer exchange


@router.get("/exchange")
async def exchange_list(user: UserDep, c: ContainerDep, kind: str = "", q: str = "", radius: float = 0) -> Doc:
    rows, chains, offers = await asyncio.gather(
        exchange.browse(c.store, c.market, user, kind=kind, query=q, radius=radius),
        exchange.swaps(c.store, c.market, user),
        exchange.inbox(c.store, user),
    )
    return {"rows": rows, "swaps": chains, "offers": offers}


@router.post("/exchange/{listing_id}/offer")
async def make_offer(listing_id: str, body: OfferBody, user: UserDep, c: ContainerDep) -> Doc:
    if listing_id.startswith("sample_"):
        raise HTTPException(409, "This is a sample listing. Real listings from farmers appear above it.")
    try:
        saved = await exchange.offer(c.store, user, listing_id, body.text, body.price)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    await push.send(
        c, saved["owner_id"], saved["farmer"], f"{saved['item']}: {saved['text'] or 'wants to talk'}", "exchange"
    )
    return saved


@router.post("/offers/{offer_id}/{step}")
async def answer_offer(offer_id: str, step: str, user: UserDep, c: ContainerDep) -> Doc:
    try:
        saved = await exchange.answer(c.store, user, offer_id, step == "accept")
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    if step == "accept":
        await push.send(c, saved["user_id"], saved["item"], "Offer accepted. Open the app to call.", "exchange")
    return saved


# ---- phone and account


@router.post("/devices")
async def add_device(body: Device, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    await push.register(c, user, body.token)
    return {"ok": True}


@router.get("/me/export")
async def export(user: UserDep, c: ContainerDep) -> Doc:
    rows = await asyncio.gather(*(c.store.find(name, user_id=user["id"], limit=500) for name in OWNED[:-1]))
    return {"profile": users.public(user), "exported_at": iso_now(), **dict(zip(OWNED, rows, strict=False))}


@router.delete("/me")
async def erase(user: UserDep, c: ContainerDep) -> dict[str, bool]:
    for link in await c.store.find("links", limit=1000):
        if user["id"] in (link["user_id"], link.get("member_id")):
            await c.store.delete("links", link["id"])
    for pool in await c.store.find("pools", limit=1000):
        if any(row["user_id"] == user["id"] for row in pool["members"]):
            await trucks.leave(c.store, user, pool["id"])
    for name in (*OWNED, "listings", "offers", "pools"):
        while rows := await c.store.find(name, user_id=user["id"], limit=200):
            await asyncio.gather(*(c.store.delete(name, row["id"]) for row in rows))
    await c.store.delete("users", user["id"])
    return {"ok": True}


@router.post("/internal/daily")
async def daily(c: ContainerDep, x_scheduler_token: str = Header("")) -> dict[str, int]:
    """Called by Cloud Scheduler: refresh prices, then notify farmers whose price alert was reached."""
    if not c.settings.scheduler_token or not secrets.compare_digest(x_scheduler_token, c.settings.scheduler_token):
        raise HTTPException(403, "Not allowed")
    rows = await c.market.refresh()
    sent = 0
    for alert in await c.store.find("alerts", status="active", limit=500):
        if alert.get("told") == today().isoformat():
            continue
        owner = await c.store.get("users", alert["user_id"])
        for hit in hits(c, owner, [alert]) if owner else []:
            quote = hit["quote"]
            name = crops.label(alert["crop"], owner.get("language") or "en-IN")
            text = f"{quote['name']}: {tools.rupees(quote['modal'])} / quintal"
            sent += await push.send(c, owner["id"], name, text, "market")
            await c.store.put("alerts", {**alert, "told": today().isoformat()})
    return {"rows": rows, "sent": sent}

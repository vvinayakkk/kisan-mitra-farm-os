"""Pages built on the farmer's own facts, from crop loss claims to the season story."""

import base64
from collections.abc import Awaitable, Callable
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from app.agent import eyes, life, tools
from app.api.deps import ContainerDep, UserDep, VoiceUserDep
from app.providers.errors import ProviderUnavailable
from app.services import farm, push
from app.services.life import around, keepsake, losses, satellite, trucks
from app.store import Doc
from app.voice.languages import resolve

router = APIRouter(prefix="/v1/life", tags=["life"])
MAX_IMAGE = 4 * 1024 * 1024


async def _context(c: ContainerDep, user: Doc, *, keep: bool = False) -> tools.Context:
    return tools.Context(c, user, await farm.snapshot(c.store, user), resolve(user.get("language")).code, keep=keep)


async def _photo(image: UploadFile, limit: int) -> bytes:
    data = await image.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "Photo too large")
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(415, "Choose a JPEG photo")
    return data


class Bill(BaseModel):
    crop: str = Field(max_length=40)
    quantity: float = Field(gt=0, le=100000)
    rate: float = Field(gt=0, le=1000000)
    paid: float | None = Field(None, ge=0)
    mandi: str = Field("", max_length=60)
    trader: str = Field("", max_length=60)
    day: str = Field("", max_length=10)
    cuts: list[Doc] = Field(default_factory=list, max_length=12)
    key: str = Field("", pattern=r"^[\w-]{0,60}$")


class NewTruck(BaseModel):
    crop: str
    qty: float = Field(gt=0, le=100)
    day: str = ""
    mandi: str = Field("", max_length=60)


class Load(BaseModel):
    qty: float = Field(gt=0, le=100)


async def _seen(reader: Callable[[tools.Context, bytes], Awaitable[Doc]], ctx: tools.Context, image: UploadFile) -> Doc:
    if not ctx.c.groq.configured:
        raise HTTPException(503, "AI key not set (GROQ_API_KEYS)")
    try:
        return await reader(ctx, await _photo(image, MAX_IMAGE))
    except ProviderUnavailable as error:
        raise HTTPException(503, "Could not read the photo, please retry") from error


@router.get("/claims")
async def claims(user: UserDep, c: ContainerDep) -> Doc:
    ctx = tools.Context(c, user, {"crops": [], "fields": []}, "en-IN")
    rows = [life.loss_view(ctx, row) for row in await keepsake.every(c.store, user, "claims")]
    return {
        "rows": rows,
        "causes": losses.CAUSES,
        "shots": losses.SHOTS,
        "window": losses.WINDOW,
        "source": losses.SOURCE,
    }


@router.post("/bill/photo")
async def bill_photo(user: VoiceUserDep, c: ContainerDep, image: Annotated[UploadFile, File()]) -> Doc:
    return await _seen(eyes.bill, await _context(c, user), image)


@router.post("/bill")
async def bill(body: Bill, user: UserDep, c: ContainerDep) -> Doc:
    return await eyes.checked(await _context(c, user), body.model_dump(), "", body.key)


@router.post("/label/photo")
async def label_photo(user: VoiceUserDep, c: ContainerDep, image: Annotated[UploadFile, File()]) -> Doc:
    return await _seen(eyes.label, await _context(c, user), image)


async def _field(c: ContainerDep, user: Doc, field: str) -> Doc:
    rows = await c.store.find("fields", user_id=user["id"], limit=20)
    chosen = next((row for row in rows if row["id"] == field), rows[0] if rows else None)
    if not chosen:
        raise HTTPException(404, "Mark your field first")
    return chosen


@router.get("/satellite")
async def satellite_now(user: UserDep, c: ContainerDep, field: str = "") -> Doc:
    chosen = await _field(c, user, field)
    found = await satellite.watch(c.store, chosen)
    ctx = tools.Context(c, user, {"crops": [], "fields": []}, resolve(user.get("language")).code)
    return {**found, "field": chosen["id"], "name": chosen["name"], "say": life.health_lines(ctx, found)}


@router.get("/near")
async def near(user: UserDep, c: ContainerDep) -> Doc:
    return await around.reports(c.store, user)


@router.post("/photos")
async def add_photo(
    user: UserDep,
    c: ContainerDep,
    image: Annotated[UploadFile, File()],
    about: Annotated[str, Form(pattern=r"^[a-z_]{2,20}$")] = "walk",
    lat: Annotated[float | None, Form(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Form(ge=-180, le=180)] = None,
) -> Doc:
    saved = await keepsake.add_photo(c.store, user, await _photo(image, keepsake.HEAVIEST), about, lat, lon)
    return {key: saved[key] for key in ("id", "at", "lat", "lon")}


@router.get("/photos/{photo_id}")
async def photo(photo_id: str, user: UserDep, c: ContainerDep) -> Response:
    found = await c.store.get("photos", photo_id)
    if not found or found["user_id"] != user["id"]:
        raise HTTPException(404, "Not found")
    return Response(
        base64.b64decode(found["data"]), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=604800"}
    )


@router.get("/trucks")
async def truck_list(user: UserDep, c: ContainerDep) -> Doc:
    return {
        "rows": await trucks.browse(c.store, user),
        "vehicles": [{"name": name, "room": room, "rate": rate} for name, room, rate in trucks.VEHICLES],
    }


@router.post("/trucks")
async def new_truck(body: NewTruck, user: UserDep, c: ContainerDep) -> Doc:
    crop = tools.crops.resolve(body.crop)
    if not crop:
        raise HTTPException(422, "Unknown crop")
    try:
        pool = await trucks.create(
            c.store, c.market, user, crop, body.qty, tools._day(body.day) if body.day else None, body.mandi
        )
    except (LookupError, ValueError) as error:
        raise HTTPException(409, str(error)) from error
    return trucks.shown(pool, user)


@router.post("/trucks/{pool_id}/join")
async def join_truck(pool_id: str, body: Load, user: UserDep, c: ContainerDep) -> Doc:
    try:
        _, pool = await trucks.join(c.store, user, pool_id, body.qty)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    if pool["user_id"] != user["id"]:
        await push.send(
            c, pool["user_id"], user.get("name") or "Farmer", f"+{body.qty:g} quintal, {pool['mandi']}", "truck"
        )
    return trucks.shown(pool, user)


@router.post("/trucks/{pool_id}/leave")
async def leave_truck(pool_id: str, user: UserDep, c: ContainerDep) -> dict[str, bool]:
    try:
        _, pool = await trucks.leave(c.store, user, pool_id)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    for row in pool["members"]:
        await push.send(c, row["user_id"], pool["mandi"], f"{user.get('name') or 'Farmer'} left the truck", "truck")
    return {"ok": True}

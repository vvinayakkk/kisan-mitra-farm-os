import secrets
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, BeforeValidator, Field

from app.api.deps import ContainerDep, UserDep
from app.api.security import AuthError, issue_session, normalize_phone, verify_firebase
from app.core.ratelimit import TokenBucket
from app.services import credentials, users
from app.services.container import Container
from app.store import Doc
from app.voice.languages import LANGUAGES

router = APIRouter(prefix="/v1", tags=["auth"])
ATTEMPTS_BY_NAME = TokenBucket(capacity=8, refill_per_second=1 / 60)
ATTEMPTS_BY_ADDRESS = TokenBucket(capacity=30, refill_per_second=1 / 20)
SIGN_UPS_BY_ADDRESS = TokenBucket(capacity=10, refill_per_second=1 / 360)


class DemoLogin(BaseModel):
    phone: str = Field(max_length=20)
    code: str = Field(max_length=8)


class PasswordLogin(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=1, max_length=128)


class SignUp(BaseModel):
    username: Annotated[str, BeforeValidator(credentials.normalize_username), Field(pattern=credentials.USERNAME)]
    password: str = Field(min_length=8, max_length=128)
    language: str = "en-IN"


class FirebaseLogin(BaseModel):
    id_token: str = Field(max_length=8000)


@router.get("/config")
async def config(c: ContainerDep) -> dict[str, object]:
    s = c.settings
    firebase = {
        "apiKey": s.firebase_api_key,
        "authDomain": s.firebase_auth_domain,
        "projectId": s.firebase_project_id,
        "appId": s.firebase_app_id,
    }
    return {
        "firebase": firebase if s.firebase_enabled else None,
        "demo_login": s.demo_login,
        "demo_phones": sorted(s.demo_numbers) if s.demo_login else [],
        "voice": {"stt": c.stt.configured, "tts": c.tts.configured, "assistant": c.groq.configured},
        "languages": [{"code": lang.code, "name": lang.name, "native": lang.native} for lang in LANGUAGES.values()],
        "prices": c.market.freshness(),
    }


@router.post("/auth/demo")
async def demo_login(body: DemoLogin, c: ContainerDep, request: Request) -> dict[str, object]:
    if not c.settings.demo_login:
        raise HTTPException(403, "Demo sign-in is disabled")
    if not ATTEMPTS_BY_ADDRESS.allow(_address(request)):
        raise HTTPException(429, "Too many tries. Please wait a few minutes.")
    phone = _phone(body.phone)
    if c.settings.demo_numbers and phone not in c.settings.demo_numbers:
        raise HTTPException(403, "Use the SMS code for this number")
    if not secrets.compare_digest(body.code.strip().encode(), c.settings.demo_otp.encode()):
        raise HTTPException(401, "Incorrect code")
    return _signed_in(c, await users.ensure(c.store, phone))


@router.post("/auth/signup", status_code=201)
async def sign_up(body: SignUp, c: ContainerDep, request: Request) -> dict[str, object]:
    if not SIGN_UPS_BY_ADDRESS.allow(_address(request)):
        raise HTTPException(429, "Too many tries. Please wait a few minutes.")
    language = body.language if body.language in LANGUAGES else "en-IN"
    try:
        user = await credentials.sign_up(c.store, body.username, body.password, language)
    except credentials.UsernameTaken as error:
        raise HTTPException(409, "That username is taken") from error
    return _signed_in(c, user)


@router.post("/auth/login")
async def password_login(body: PasswordLogin, c: ContainerDep, request: Request) -> dict[str, object]:
    name = credentials.normalize_username(body.username)
    if not ATTEMPTS_BY_ADDRESS.allow(_address(request)) or not ATTEMPTS_BY_NAME.allow(name):
        raise HTTPException(429, "Too many tries. Please wait a few minutes.")
    user = await credentials.sign_in(c.store, name, body.password)
    if not user:
        raise HTTPException(401, "Wrong username or password")
    return _signed_in(c, user)


@router.post("/auth/firebase")
async def firebase_login(body: FirebaseLogin, c: ContainerDep) -> dict[str, object]:
    if not c.settings.firebase_enabled:
        raise HTTPException(503, "Phone OTP key not set")
    try:
        phone = await verify_firebase(body.id_token, c.settings.firebase_project_id)
    except AuthError as error:
        raise HTTPException(401, str(error)) from error
    return _signed_in(c, await users.ensure(c.store, phone))


@router.get("/me")
async def me(user: UserDep) -> Doc:
    return users.public(user)


@router.patch("/me")
async def update_me(body: dict[str, object], user: UserDep, c: ContainerDep) -> Doc:
    return users.public(await users.update(c.store, user, body))


def _phone(raw: str) -> str:
    try:
        return normalize_phone(raw)
    except AuthError as error:
        raise HTTPException(422, str(error)) from error


def _signed_in(c: Container, user: Doc) -> dict[str, object]:
    return {"token": issue_session(user["id"], "farmer", c.settings.session_secret), "user": users.public(user)}


def _address(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    return forwarded or (request.client.host if request.client else "unknown")

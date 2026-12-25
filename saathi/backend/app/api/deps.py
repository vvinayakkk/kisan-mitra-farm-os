from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request

from app.api.security import AuthError, read_session
from app.core.ratelimit import TokenBucket
from app.services.container import Container
from app.store import Doc


def container(request: Request) -> Container:
    return request.app.state.container


ContainerDep = Annotated[Container, Depends(container)]


async def current_user(c: ContainerDep, authorization: Annotated[str, Header()] = "") -> Doc:
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(401, "Sign in required")
    try:
        claims = read_session(token, c.settings.session_secret)
    except AuthError as error:
        raise HTTPException(401, str(error)) from error
    user = await c.store.get("users", str(claims["sub"]))
    if not user:
        raise HTTPException(401, "Account not found, please sign in again")
    return user


UserDep = Annotated[Doc, Depends(current_user)]


VOICE_LIMIT = TokenBucket(capacity=40, refill_per_second=1)


async def voice_user(user: UserDep) -> Doc:
    if not VOICE_LIMIT.allow(user["id"]):
        raise HTTPException(429, "You are speaking very fast. Please wait a few seconds.")
    return user


VoiceUserDep = Annotated[Doc, Depends(voice_user)]

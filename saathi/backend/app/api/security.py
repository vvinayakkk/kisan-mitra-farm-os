import re
import time

import jwt
from cryptography.x509 import load_pem_x509_certificate

from app.core.http import client

CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
PHONE = re.compile(r"^\+[1-9]\d{9,14}$")
SESSION_DAYS = 30

_certs: dict[str, object] = {}
_certs_expiry = 0.0


class AuthError(ValueError):
    pass


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"[^\d+]", "", raw or "")
    if re.fullmatch(r"\d{10}", digits):
        digits = "+91" + digits
    if not PHONE.match(digits):
        raise AuthError("Enter a valid mobile number")
    return digits


def issue_session(user_id: str, role: str, secret: str, *, expires: int | None = None) -> str:
    deadline = int(time.time()) + SESSION_DAYS * 86400
    payload = {"sub": user_id, "role": role, "exp": min(deadline, expires) if expires is not None else deadline}
    return jwt.encode(payload, secret, algorithm="HS256")


def read_session(token: str, secret: str) -> dict[str, object]:
    try:
        return jwt.decode(token, secret, algorithms=["HS256"])
    except jwt.PyJWTError as error:
        raise AuthError("Session expired, please sign in again") from error


async def _public_keys() -> dict[str, object]:
    global _certs, _certs_expiry
    if _certs and time.time() < _certs_expiry:
        return _certs
    response = await client().get(CERTS_URL, timeout=5.0)
    response.raise_for_status()
    match = re.search(r"max-age=(\d+)", response.headers.get("cache-control", ""))
    _certs_expiry = time.time() + (int(match.group(1)) if match else 3600)
    _certs = {kid: load_pem_x509_certificate(pem.encode()).public_key() for kid, pem in response.json().items()}
    return _certs


async def verify_firebase(id_token: str, project_id: str) -> str:
    try:
        header = jwt.get_unverified_header(id_token)
        key = (await _public_keys()).get(header.get("kid", ""))
        if key is None:
            raise AuthError("Unknown signing key")
        claims = jwt.decode(
            id_token,
            key,
            algorithms=["RS256"],
            audience=project_id,
            issuer=f"https://securetoken.google.com/{project_id}",
        )
    except jwt.PyJWTError as error:
        raise AuthError("Sign-in could not be verified") from error
    phone = claims.get("phone_number")
    if claims.get("firebase", {}).get("sign_in_provider") != "phone" or not phone:
        raise AuthError("Phone sign-in required")
    return str(phone)

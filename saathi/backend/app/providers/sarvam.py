import base64

import httpx

from app.core.http import client
from app.providers.errors import ProviderNotConfigured, ProviderUnavailable

BASE_URL = "https://api.sarvam.ai"


class Sarvam:
    def __init__(self, api_key: str, stt_model: str, tts_model: str, speaker: str = "") -> None:
        self._key = api_key
        self._stt_model = stt_model
        self._tts_model = tts_model
        self._speaker = speaker

    @property
    def configured(self) -> bool:
        return bool(self._key)

    def _headers(self) -> dict[str, str]:
        if not self._key:
            raise ProviderNotConfigured("SARVAM_API_KEY not set")
        return {"api-subscription-key": self._key}

    async def transcribe(self, audio: bytes, filename: str, mime: str, language: str) -> str:
        data = {"model": self._stt_model, "language_code": language or "unknown"}
        try:
            response = await client().post(
                f"{BASE_URL}/speech-to-text",
                data=data,
                files={"file": (filename, audio, mime)},
                headers=self._headers(),
                timeout=8.0,
            )
        except (httpx.TransportError, httpx.TimeoutException) as error:
            raise ProviderUnavailable("sarvam stt unreachable") from error
        if response.status_code != 200:
            raise ProviderUnavailable(f"sarvam stt {response.status_code}")
        return str(response.json().get("transcript", "")).strip()

    async def synthesize(self, text: str, language: str) -> bytes:
        body: dict[str, object] = {
            "text": text,
            "target_language_code": language,
            "model": self._tts_model,
            "output_audio_codec": "mp3",
            "speech_sample_rate": 24000,
        }
        if self._speaker:
            body["speaker"] = self._speaker
        try:
            response = await client().post(
                f"{BASE_URL}/text-to-speech", json=body, headers=self._headers(), timeout=8.0
            )
        except (httpx.TransportError, httpx.TimeoutException) as error:
            raise ProviderUnavailable("sarvam tts unreachable") from error
        if response.status_code != 200:
            raise ProviderUnavailable(f"sarvam tts {response.status_code}")
        audios = response.json().get("audios") or []
        if not audios:
            raise ProviderUnavailable("sarvam tts returned no audio")
        return base64.b64decode(audios[0])

from dataclasses import dataclass

from app.providers.errors import ProviderUnavailable
from app.providers.groq import Groq
from app.providers.sarvam import Sarvam

EXTENSIONS = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/opus": "ogg",
    "audio/amr": "amr",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
}


@dataclass(frozen=True)
class Transcript:
    text: str
    provider: str


class SpeechToText:
    def __init__(self, sarvam: Sarvam, groq: Groq, whisper_model: str) -> None:
        self._sarvam = sarvam
        self._groq = groq
        self._whisper_model = whisper_model

    @property
    def configured(self) -> bool:
        return self._sarvam.configured or self._groq.configured

    async def transcribe(self, audio: bytes, mime: str, language: str) -> Transcript:
        base_mime = mime.split(";")[0].strip().lower() or "audio/webm"
        filename = f"speech.{EXTENSIONS.get(base_mime, 'webm')}"
        if self._sarvam.configured:
            try:
                return Transcript(await self._sarvam.transcribe(audio, filename, base_mime, language), "sarvam")
            except ProviderUnavailable:
                if not self._groq.configured:
                    raise
        text = await self._groq.transcribe(audio, filename, base_mime, self._whisper_model, language)
        return Transcript(text, "groq")

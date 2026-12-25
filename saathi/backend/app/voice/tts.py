import asyncio
from collections import OrderedDict

from app.providers.errors import ProviderUnavailable
from app.providers.sarvam import Sarvam


class TextToSpeech:
    def __init__(self, sarvam: Sarvam, capacity: int = 512) -> None:
        self._sarvam = sarvam
        self._cache: OrderedDict[tuple[str, str], bytes] = OrderedDict()
        self._inflight: dict[tuple[str, str], asyncio.Task[bytes]] = {}
        self._capacity = capacity

    @property
    def configured(self) -> bool:
        return self._sarvam.configured

    async def speak(self, text: str, language: str) -> bytes | None:
        if not self.configured or not text.strip():
            return None
        key = (language, text.strip())
        if key in self._cache:
            self._cache.move_to_end(key)
            return self._cache[key]
        task = self._inflight.get(key) or asyncio.create_task(self._sarvam.synthesize(key[1], language))
        self._inflight[key] = task
        try:
            audio = await task
        except ProviderUnavailable:
            return None
        finally:
            self._inflight.pop(key, None)
        self._remember(key, audio)
        return audio

    def _remember(self, key: tuple[str, str], audio: bytes) -> None:
        self._cache[key] = audio
        if len(self._cache) > self._capacity:
            self._cache.popitem(last=False)

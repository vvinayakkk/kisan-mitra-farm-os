from collections.abc import AsyncIterator
from typing import Any

import httpx
import orjson

from app.core.http import client
from app.providers.errors import ProviderUnavailable

URL = "https://api.sarvam.ai/v1/chat/completions"


def arrange(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """This model takes one system message, first, then one question; earlier talk goes into the rules."""
    *before, asked = [m for m in messages if m["role"] != "system"]
    rules = [m["content"] for m in messages if m["role"] == "system"]
    if before:
        rules.insert(1, "Earlier talk, already answered:\n" + "\n".join(f"{m['role']}: {m['content']}" for m in before))
    return [*([{"role": "system", "content": "\n\n".join(rules)}] if rules else []), asked]


class SarvamChat:
    """Language model made for Indian languages. Words every reply, and decides when Groq has no quota left."""

    def __init__(self, key: str, model: str) -> None:
        self._key, self._model = key, model

    @property
    def configured(self) -> bool:
        return bool(self._key)

    async def stream(self, payload: dict[str, Any]) -> AsyncIterator[str]:
        body = {
            "model": self._model, "messages": arrange(payload["messages"]), "stream": True,
            "temperature": payload.get("temperature", 0.3), "max_tokens": payload.get("max_completion_tokens", 700),
            "reasoning_effort": None,
        }  # fmt: skip
        started = False
        try:
            async with client().stream(
                "POST", URL, json=body, headers={"api-subscription-key": self._key}, timeout=12.0
            ) as response:
                if response.status_code != 200:
                    await response.aread()
                    raise ProviderUnavailable(f"sarvam chat {response.status_code} {response.text[:160]}")
                async for line in response.aiter_lines():
                    if not line.startswith("data: {"):
                        continue
                    for choice in orjson.loads(line[6:]).get("choices") or []:
                        if text := (choice.get("delta") or {}).get("content"):
                            started = True
                            yield text
        except (httpx.TransportError, ValueError) as error:
            raise ProviderUnavailable("sarvam chat failed") from error
        if not started:
            raise ProviderUnavailable("sarvam chat gave nothing")

from collections.abc import AsyncIterator
from typing import Any

import httpx
import orjson

from app.core.http import client
from app.providers.errors import ProviderUnavailable

BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"


class Gemini:
    """Spare language model, used only when every Groq key is busy."""

    def __init__(self, key: str, model: str) -> None:
        self._key, self._model = key, model

    @property
    def configured(self) -> bool:
        return bool(self._key)

    async def stream(self, payload: dict[str, Any]) -> AsyncIterator[str]:
        roles = {"assistant": "model", "user": "user"}
        rules = [m["content"] for m in payload["messages"] if m["role"] == "system"]
        body = {
            "contents": [
                {"role": roles[m["role"]], "parts": [{"text": m["content"]}]}
                for m in payload["messages"]
                if m["role"] in roles
            ],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": payload.get("max_completion_tokens", 700),
                "thinkingConfig": {"thinkingBudget": 0},
            },
        }
        if rules:
            body["systemInstruction"] = {"parts": [{"text": "\n".join(rules)}]}
        started = False
        try:
            async with client().stream(
                "POST",
                f"{BASE_URL}/{self._model}:streamGenerateContent?alt=sse",
                json=body,
                headers={"x-goog-api-key": self._key},
                timeout=12.0,
            ) as response:
                if response.status_code != 200:
                    raise ProviderUnavailable(f"gemini {response.status_code}")
                async for line in response.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    for candidate in orjson.loads(line[6:]).get("candidates") or []:
                        for part in (candidate.get("content") or {}).get("parts") or []:
                            if part.get("text"):
                                started = True
                                yield part["text"]
        except (httpx.TransportError, ValueError) as error:
            raise ProviderUnavailable("gemini failed") from error
        if not started:
            raise ProviderUnavailable("gemini gave nothing")

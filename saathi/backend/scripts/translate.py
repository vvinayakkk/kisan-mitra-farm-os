"""Fill missing translations of a flat English JSON file. Usage: translate.py <folder with en.json> ["what the text is"]"""

import asyncio
import json
import os
import re
import sys
from pathlib import Path

import httpx

NAMES = {
    "hi": "Hindi", "mr": "Marathi", "bn": "Bengali", "ta": "Tamil", "te": "Telugu", "kn": "Kannada", "ml": "Malayalam",
    "gu": "Gujarati", "pa": "Punjabi (Gurmukhi script)", "od": "Odia",
}  # fmt: skip
MODELS = os.environ.get("MODELS", "gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemini-flash-lite-latest").split(",")
URL = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"
SIZE = int(os.environ.get("SIZE", "50"))


BLOCK = {"hi": 9, "mr": 9, "bn": 9.5, "pa": 10, "gu": 10.5, "od": 11, "ta": 11.5, "te": 12, "kn": 12.5, "ml": 13}


def native(code: str, text: str) -> bool:
    """False when the words are in another Indian script, or in look-alike letters."""
    start = int(BLOCK[code] * 256)
    letters = [ord(c) for c in text if c.isalpha() and ord(c) > 0x2FF]
    return all(start <= c < start + 128 for c in letters)


def holes(text: str) -> list[str]:
    return sorted(re.findall(r"\{\w+\}", text))


async def batch(client: httpx.AsyncClient, gate: asyncio.Semaphore, code: str, part: dict, about: str) -> dict:
    ask = (
        f"Translate the values of this JSON into {NAMES[code]} for {about}. Use the simple everyday words a village farmer "
        "speaks, in the native script, respectful and gender-neutral, never word-for-word. The assistant is called Mitra. "
        "Keep every {placeholder} exactly as it is, once each, and place it naturally. Keep brand names, chemical names, "
        "NPK, GPS, PDF and numbers readable. Return only JSON with the same keys.\n"
        + json.dumps(part, ensure_ascii=False)
    )
    body = {
        "contents": [{"parts": [{"text": ask}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    async with gate:
        for attempt in range(6):
            model = MODELS[attempt % len(MODELS)]
            try:
                reply = await client.post(URL.format(model), json=body)
                if reply.status_code == 200:
                    text = "".join(p.get("text", "") for p in reply.json()["candidates"][0]["content"]["parts"])
                    out = json.loads(text)
                    out = out[0] if isinstance(out, list) else out
                    return {
                        k: out[k].strip()
                        for k in part
                        if isinstance(out.get(k), str)
                        and out[k].strip()
                        and holes(out[k]) == holes(part[k])
                        and native(code, out[k])
                    }
                problem = f"{reply.status_code}"
            except (httpx.HTTPError, ValueError, KeyError, IndexError) as error:
                problem = type(error).__name__
            print(code, model, problem, flush=True)
            await asyncio.sleep(3 * (attempt + 1))
    return {}


async def main(folder: Path, about: str) -> None:
    source = json.loads((folder / "en.json").read_text(encoding="utf-8"))
    gate = asyncio.Semaphore(int(os.environ.get("PARALLEL", "8")))
    async with httpx.AsyncClient(timeout=50, headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]}) as client:

        async def language(code: str) -> None:
            path = folder / f"{code}.json"
            have = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
            have = {k: v for k, v in have.items() if k in source and holes(v) == holes(source[k])}
            missing = [k for k in source if k not in have]
            parts = [{k: source[k] for k in missing[i : i + SIZE]} for i in range(0, len(missing), SIZE)]

            async def one(part: dict) -> None:
                have.update(await batch(client, gate, code, part, about))
                ordered = {k: have[k] for k in source if k in have}
                path.write_text(json.dumps(ordered, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")

            await asyncio.gather(*(one(part) for part in parts))
            print(code, len(have), "of", len(source), flush=True)

        await asyncio.gather(*(language(code) for code in NAMES))


if __name__ == "__main__":
    asyncio.run(main(Path(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else "a farming app"))

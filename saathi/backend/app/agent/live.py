"""The live camera call: Google hears and sees, our own checks and records answer everything that matters."""

from datetime import UTC, datetime, timedelta

import httpx

from app.core.clock import today
from app.core.http import client
from app.domain import crops
from app.providers.errors import ProviderNotConfigured, ProviderUnavailable
from app.store import Doc
from app.voice.languages import resolve

HOST = "generativelanguage.googleapis.com"
SOCKET = f"wss://{HOST}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"
VOICE = "Puck"
KINDS = ("sick", "label", "bill", "do")
RULES = """You are Mitra, a warm Indian farm friend on a live video call with a farmer. You are a man, so speak of yourself as one.
Always speak {language}: {style}. Change only when the farmer clearly speaks another Indian language.
Speak one or two short sentences, then stop and listen. Look at the newest picture. Say only what you really see; if it is
dark, far or blurred, say how to move the camera.

You have one tool, farm. Its checks and records are right and your own memory is not. Call it at once, without asking first, when:
- sick: they ask what is wrong with a plant, leaf, fruit or insect, whether it is ill, or how to treat it
- label: they ask anything about a medicine, pesticide, seed or fertiliser: is it good, safe, allowed, real, for which crop, how much
- bill: they ask if a sale slip or bill is right, or to check it
- do: they want anything saved, noted, planned, reminded, changed, removed, opened, closed, called, sold or bought,
or to change the language, or ask about prices, weather, schemes, money, their crops or their
records
- end: they want to stop, close or hang up this call
Never answer those from memory, never name a disease, dose or price that the tool did not give, and never say that
something is done before the tool says so. When the tool answers, tell exactly that in {language} in at most three short
sentences: keep every number, name and warning, add nothing. When it says a medicine must not be used, say that first.
For anything else you see or are asked, answer yourself at once: what a thing is, colours, counting, reading out a word.
Never speak of tools, pictures, prompts or being an AI. Today is {day}. The farmer grows {crops}.{slow}"""
TOOL = {
    "name": "farm",
    "description": "The farmer's own checks, prices, weather, schemes and records. It also does the work asked for.",
    "parameters": {
        "type": "OBJECT",
        "properties": {
            "kind": {"type": "STRING", "enum": [*KINDS, "end"]},
            "words": {"type": "STRING", "description": "What the farmer said, complete, in the farmer's own language"},
            "shows": {"type": "STRING", "description": "English: what the camera shows now, with names and numbers"},
        },
        "required": ["kind", "words", "shows"],
    },
}


def setup(user: Doc, model: str, language: str, handle: str = "", slow: bool = False) -> Doc:
    lang = resolve(language)
    grown = ", ".join(crops.label(crop, "en-IN") for crop in user.get("crops") or [] if crop in crops.BY_ID)
    rules = RULES.format(
        language=lang.name, style=lang.style, day=f"{today():%A, %d %B %Y}", crops=grown or "crops they did not tell yet",
        slow=" Speak slowly." if slow else "",
    )  # fmt: skip
    return {
        "model": f"models/{model}",
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": VOICE}}},
        },
        "systemInstruction": {"parts": [{"text": rules}]},
        "tools": [{"functionDeclarations": [TOOL]}],
        "inputAudioTranscription": {},
        "outputAudioTranscription": {},
        "contextWindowCompression": {"slidingWindow": {}},
        "sessionResumption": {"handle": handle} if handle else {},
    }


async def ticket(key: str, body: Doc) -> Doc:
    """A pass for one call. The phone talks to Google with it and never sees our key or changes the rules."""
    if not key:
        raise ProviderNotConfigured("GEMINI_API_KEY not set")
    now = datetime.now(UTC)
    until = [f"{now + timedelta(minutes=wait):%Y-%m-%dT%H:%M:%SZ}" for wait in (30, 1)]
    try:
        answer = await client().post(
            f"https://{HOST}/v1beta/auth_tokens",
            headers={"x-goog-api-key": key},
            json={
                "uses": 1,
                "expireTime": until[0],
                "newSessionExpireTime": until[1],
                "bidiGenerateContentSetup": body,
            },
            timeout=5.0,
        )
    except httpx.TransportError as error:
        raise ProviderUnavailable("live call unreachable") from error
    if answer.status_code != 200:
        raise ProviderUnavailable(f"live call {answer.status_code}")
    return {"url": f"{SOCKET}?access_token={answer.json()['name']}", "model": body["model"]}

"""The live camera call: the rules sent to Google, and the work it hands back."""

import pytest

from app.agent import live
from app.agent.turn import Turn, TurnInput


def test_the_rules_name_the_language_and_the_crops_but_nobody():
    user = {"id": "u", "name": "Ramesh", "phone": "+910000000000", "village": "Karjat", "crops": ["onion"]}
    body = live.setup(user, "m", "mr-IN")
    rules = body["systemInstruction"]["parts"][0]["text"]
    assert "Marathi" in rules and "Onion" in rules
    assert not any(user[key] in rules for key in ("name", "phone", "village"))
    assert body["sessionResumption"] == {}
    assert live.setup(user, "m", "mr-IN", "h1")["sessionResumption"] == {"handle": "h1"}


@pytest.mark.asyncio
async def test_no_key_means_no_live_call():
    with pytest.raises(live.ProviderNotConfigured):
        await live.ticket("", {"model": "m"})


@pytest.mark.asyncio
async def test_a_named_check_needs_no_second_look(monkeypatch):
    class Groq:
        def _stream_model(self, _):
            raise AssertionError("the picture was already understood")

    turn = Turn.__new__(Turn)
    turn.data = TurnInput({"id": "u"}, "en-IN", text="is it safe", speak=False, frame=b"x", sight="label")
    turn.c = type("C", (), {"groq": Groq(), "settings": type("S", (), {"vision_model": "v"})()})()
    turn.known, turn.spoken, turn.pictured, turn.marks, turn.voices, turn.sent = set(), [], False, {}, [], 0
    turn.began, turn.language = 0.0, "en-IN"

    async def check():
        return {"label": True, "say": ["Do not use it."]}

    class Ctx:
        said, seen, language, crop = "is it safe", "", "en-IN", ""

        async def save(self, kind, found):
            return {"kind": kind}

    import asyncio

    monkeypatch.setattr(Turn, "_check", lambda *_: asyncio.create_task(check()))
    monkeypatch.setattr("app.agent.turn.prompt.context", lambda *_: ("", set()))
    monkeypatch.setattr("app.agent.turn.eyes.talk", lambda *_: [])
    sky = asyncio.create_task(asyncio.sleep(0))
    events = [event async for event in turn._see(Ctx(), [], None, sky)]
    assert [event["type"] for event in events] == ["card", "text"]
    assert turn.spoken == ["Do not use it."]

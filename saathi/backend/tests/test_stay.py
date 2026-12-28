"""The talk stays where the farmer is: no picture, page or old camera talk that nobody asked for."""

import time

import orjson
import pytest

from app.agent import instant, prompt, scene, tools
from app.agent.splitter import ReplySplitter
from app.agent.turn import Turn, TurnInput
from app.api.routes_voice import _ndjson

STEPS = {"type": "show_steps", "title": "Seed", "items": ["Soak", "Dry", "Sow"]}


def context(said, screen="market", page="market"):
    return tools.Context(None, {"id": "u"}, {"crops": [], "fields": []}, "en-IN", screen, said, page=page)


@pytest.mark.parametrize(
    "said",
    ["explain this page to me", "explain this", "what is this page for", "इस पेज को समझाओ", "ये पेज क्या है", "हे पान समजावून सांगा",
     "இந்தப் பக்கத்தை விளக்கு", "ఈ పేజీ వివరించు", "এই পেজটা বুঝিয়ে দাও", "how do I use this page", "यह क्या है", "रुको, यह क्या है", "Stop. Explain this."],
)  # fmt: skip
def test_the_page_explains_itself(said):
    assert Turn._quick(context(said), False).actions == [{"type": "explain_page"}]


@pytest.mark.parametrize(
    "said",
    ["what is a name", "what is the onion price on this page", "which page is this", "what is a hybrid seed", "where am I", "tell me about wheat rust",
     "what can I do here", "explain drip irrigation"],
)  # fmt: skip
def test_a_question_is_not_a_tour(said):
    found = Turn._quick(context(said), False)
    assert not found or found.actions != [{"type": "explain_page"}]


@pytest.mark.parametrize(
    "said, screen, drawn",
    [
        ("how do I treat seed", "voice", True),
        ("how do I treat seed", "market", False),
        ("what is a name", "voice", False),
        ("बीज उपचार कैसे करें", "voice", True),
        ("why are leaves green", "voice", False),
    ],
)
def test_steps_are_drawn_only_when_asked(said, screen, drawn):
    actions = [STEPS] if screen in ("voice", "chat") and scene.HOW.search(said) else []
    assert bool(actions) is drawn


def test_the_screen_never_changes_unasked():
    opened = {"type": "open_screen", "screen": "weather"}
    assert Turn._stay(context("will it rain today"), opened)["type"] == "show_weather"
    assert Turn._stay(context("what is a name"), {"type": "open_screen", "screen": "tools"}) is None
    assert Turn._stay(context("open the weather page"), opened) == opened


def test_camera_talk_stays_on_the_camera():
    now = time.time()
    rows = [
        {"text": "a leaf", "via": "call", "ts": now - 60},
        {"text": "onion price", "ts": now - 60},
        {"text": "old talk", "ts": now - 5000},
    ]
    turn = Turn(None, TurnInput(user={"id": "u"}, language="en-IN", screen="voice"))
    assert [row["text"] for row in turn._same_talk(rows)] == ["onion price"]
    turn.data.screen = "call"
    assert [row["text"] for row in turn._same_talk(rows)] == ["a leaf"]


def test_a_reply_without_actions_is_still_a_reply():
    splitter = ReplySplitter()
    assert "called" in splitter.feed('{"actions":[]}\n###\nA name is what someone is called.') + splitter.finish()


def test_a_request_without_a_spoken_reply_is_not_answered_later():
    recent = [
        {"role": "user", "text": "explain this page"},
        {"role": "assistant", "text": "Onion is 1,650."},
        {"role": "user", "text": "onion price"},
    ]
    assert [row["text"] for row in prompt.answered(recent)] == ["onion price", "Onion is 1,650."]


@pytest.mark.parametrize(
    "said",
    ["what is rain water harvesting", "what are fertilisers", "why does it rain", "what does msp mean", "खाद क्या होती है", "मंडी भाव का मतलब",
     "ठिबक सिंचन म्हणजे काय", "মাটি পরীক্ষা কাকে বলে", "மழைநீர் சேமிப்பு என்றால் என்ன", "ఎరువు అంటే ఏమిటి", "ಗೊಬ್ಬರ ಎಂದರೇನು", "മഴ എന്നാൽ എന്താണ്",
     "ખાતર એટલે શું", "ਖਾਦ ਕੀ ਹੁੰਦੀ ਹੈ", "ସାର କାହାକୁ କୁହନ୍ତି"],
)  # fmt: skip
def test_what_a_word_means_is_never_answered_by_a_keyword(said):
    assert instant.understand(said) is None


@pytest.mark.parametrize(
    "said",
    ["what is the price of onion", "what is onion price today", "what is the weather today", "प्याज का भाव क्या है"],
)
def test_a_price_or_weather_question_is_still_instant(said):
    assert instant.understand(said)


@pytest.mark.parametrize("recent", [[], [{"role": "user", "text": ""}]])
def test_the_first_talk_has_no_history(recent):
    assert prompt.answered(recent) == []


async def test_a_crash_is_told_and_never_silent():
    async def broken():
        yield {"type": "transcript", "text": "hello"}
        raise ValueError("bug")

    lines = [orjson.loads(line) async for line in _ndjson(broken())]
    assert [line["type"] for line in lines] == ["transcript", "error"]

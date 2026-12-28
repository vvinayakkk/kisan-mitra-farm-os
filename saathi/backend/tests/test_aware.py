import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.agent import instant, parts, spoken, touch, trail
from app.agent.turn import Turn, TurnInput
from scripts.part_names import collect

ROWS = [
    {"kind": "page", "text": "home", "page": "home", "ago": 200},
    {"kind": "page", "text": "market", "page": "market", "ago": 150},
    {"kind": "page", "text": "price onion", "page": "price", "ago": 100},
    {"kind": "tap", "text": "Where to sell", "page": "price", "ago": 90},
    {"kind": "page", "text": "market", "page": "market", "ago": 5},
]


@pytest.mark.parametrize(
    ("said", "about"),
    [
        ("what can I do here", "can"), ("यहाँ क्या कर सकते हैं", "can"), ("இங்கே என்ன செய்யலாம்", "can"),
        ("which button did I press last", "press"), ("मैंने अभी क्या किया", "press"), ("हमने अभी क्या दबाया", "press"),
        ("where was I before this", "way"), ("where have I been so far", "way"), ("इससे पहले कहाँ था मैं", "way"),
        ("where am I", None), ("मैं कहाँ हूँ", None),
    ],
)  # fmt: skip
def test_questions_about_the_app_need_no_model(said: str, about: str | None) -> None:
    found = instant.match(said, False)
    assert found
    assert found.actions == [{"type": "where_am_i", **({"about": about} if about else {})}]


@pytest.mark.parametrize(
    "said",
    [
        "what can I do about white flies",
        "where can I sell onion",
        "what did I spend on urea",
        "मैंने यूरिया पर क्या खर्च किया",
    ],
)
def test_farm_questions_are_not_taken_for_app_questions(said: str) -> None:
    found = instant.match(said, False)
    assert not found or all(action["type"] not in ("where_am_i", "go_back") for action in found.actions)


@pytest.mark.parametrize("said", ["go back", "close this", "वापस जाओ", "मागे जा", "பின்னால் போ"])
def test_back_is_instant(said: str) -> None:
    assert instant.match(said, False).actions == [{"type": "go_back"}]


def test_pages_before_are_latest_first() -> None:
    assert trail.been(ROWS, "market") == ["price onion", "home"]
    assert trail.been(ROWS[:3], "price onion") == ["market", "home"]


def test_the_trail_is_cleaned_and_told_in_words() -> None:
    rows = trail.read(json.dumps([*ROWS, {"kind": "virus", "text": "x", "ago": 1}, "odd"]))
    assert len(rows) == 5
    told = trail.describe(rows)
    assert 'pressed "Where to sell"' in told and "Onion" in told
    assert trail.read("not json") == []
    assert all(f"page_{page}" in spoken.table("en") for page in trail.PURPOSE)


def test_only_a_spoken_wish_presses_a_delete_button() -> None:
    rows = touch.read(json.dumps([{"id": 1, "kind": "button", "label": "Delete my data", "danger": True}]))

    def press(said: str) -> object:
        ctx = SimpleNamespace(controls=rows, step=0, before="", said=said)
        return asyncio.run(touch.use_screen.__wrapped__(ctx, [{"id": 1}]))

    assert press("delete my data").ui
    with pytest.raises(LookupError):
        press("show me the weather")


def test_a_whole_label_presses_its_button() -> None:
    rows = touch.read(
        json.dumps(
            [{"id": 1, "kind": "button", "label": "Compare two schemes"}, {"id": 2, "kind": "button", "label": "Sell"}]
        )
    )
    assert touch.named("compare two schemes", rows)["steps"] == [{"id": 1}]
    assert touch.named("sell", rows) is None


def test_parts_the_voice_can_open_exist_in_the_app():
    source = "\n".join(path.read_text() for path in (Path(__file__).parents[2] / "web/src/screens").rglob("*.ts*"))
    for page, inside in parts.LABELS.items():
        for part in inside:
            assert f"'{part}'" in source, (page, part)


def test_part_names_are_the_ones_on_screen():
    assert json.loads(parts.NAMES.read_text()) == collect(), "run scripts/part_names.py"


@pytest.mark.parametrize(
    ("said", "page", "want"),
    [
        ("open the budget tab in accounts", "home", ("money", "budget")),
        ("open the seed calculator for wheat with 3 acres", "home", ("tools", "seed")),
        ("open the land units calculator", "money", ("tools", "units")),
        ("open the loan calculator and set the amount to 300000", "home", ("tools", "loan_cost")),
        ("open the seven days part", "weather", ("weather", "week")),
        ("open the water part", "weather", ("weather", "water")),
        ("open the water calculator", "home", ("tools", "water_need")),
        ("open my papers", "schemes", ("schemes", "papers")),
        ("बजेट टॅब उघडा", "money", ("money", "budget")),
        ("నా కాగితాలు ట్యాబ్ తెరవండి", "schemes", ("schemes", "papers")),
        ("હિસાબમાં લેણાં દેવાં વાળો ભાગ ખોલો", "home", ("money", "dues")),
        ("open the weather page", "home", None),
        ("open the onion page", "market", None),
    ],
)
def test_a_part_is_found_by_its_name(said, page, want):
    assert parts.asked(said)
    assert parts.find(said, page) == want


@pytest.mark.parametrize(
    "said", ["show me the profit of onion", "what is the weather this week", "how much seed for wheat"]
)
def test_a_question_does_not_open_a_part(said):
    assert not parts.asked(said)


def test_a_figure_not_on_the_page_yet_is_pointed_out():
    field = {"kind": "number", "label": "Acres", "value": "4"}
    ctx = SimpleNamespace(said="seed calculator for 3 acres", before="opened the tools page", controls=[field])
    assert "holds 3 yet" in touch.unset(ctx)
    ctx.before = "opened the tools page; set Acres to 3"
    assert touch.unset(ctx) == ""


def test_a_turn_hands_the_finished_steps_and_the_page_to_the_tools(monkeypatch):
    seen = {}

    async def think(self, ctx, *_):
        seen["ctx"] = ctx
        self.spoken.append("ok")
        yield {"type": "text", "index": 0, "text": "ok"}

    class Store:
        async def find(self, *_, **__):
            return []

        async def get(self, *_):
            return None

        async def put(self, _, doc):
            return doc

    settings = SimpleNamespace()
    box = SimpleNamespace(store=Store(), settings=settings, tts=SimpleNamespace(configured=False))
    user = {"id": "u", "name": "A"}
    data = TurnInput(
        user, "en-IN", text="and then", speak=False, page="tools", trail=ROWS, step=1, before="set Acres to 3"
    )
    monkeypatch.setattr(Turn, "_think", think)

    async def listen():
        async for _ in Turn(box, data).run():
            pass

    asyncio.run(listen())
    ctx = seen["ctx"]
    assert (ctx.before, ctx.step, ctx.page, ctx.trail, ctx.keep) == ("set Acres to 3", 1, "tools", ROWS, True)


@pytest.mark.parametrize(
    ("said", "want"),
    [
        ("open the KCC form", {"type": "fill_form", "form": "kcc"}),
        ("open PM Kisan scheme", {"type": "open_screen", "screen": "schemes", "part": "pm-kisan"}),
        ("पीएम किसान योजना खोलो", {"type": "open_screen", "screen": "schemes", "part": "pm-kisan"}),
        ("open the crop insurance scheme", {"type": "open_screen", "screen": "schemes", "part": "pmfby"}),
        ("open the schemes page", {"type": "open_screen", "screen": "schemes", "part": ""}),
    ],
)
def test_a_named_form_or_scheme_opens_itself(said, want):
    assert instant.match(said, False).actions == [want]


def test_a_field_is_filled_by_its_name():
    rows = [
        {"id": 4, "kind": "field", "label": "ज़मीन एकड़ में", "en": "Land in acres", "value": "4", "off": False},
        {"id": 5, "kind": "number", "label": "Price", "value": "", "off": False},
    ]
    done = {"type": "use_screen", "steps": [{"id": 4, "value": "6"}]}
    assert touch.filled("set land in acres to 6 on this page", rows) == done
    assert touch.filled("ज़मीन एकड़ में 6 कर दो", rows) == done
    assert touch.filled("I sold onion at a price of 2000", rows) is None
    assert touch.filled("land in acres", rows) is None


@pytest.mark.parametrize(
    ("said", "to"),
    [
        ("go to the top", "top"),
        ("Scroll down.", "down"),
        ("थोड़ा नीचे जाओ", "down"),
        ("scroll to the bottom", "bottom"),
        ("वर जा", "up"),
    ],
)
def test_the_page_moves_without_the_model(said, to):
    assert instant.match(said, False).actions == [{"type": "scroll", "to": to}]
    assert instant.match("go to the market page", False).actions[0]["type"] == "open_screen"


def test_page_help_names_tasks_not_leftover_buttons():
    row = {"kind": "button", "over": False, "off": False, "danger": False}
    rows = [{**row, "label": "पक्का नहीं", "en": "Not sure"}, {**row, "label": "Add work"}]
    assert touch.offers(rows) == ["Add work"]
    assert trail.ASKS.keys() == trail.PURPOSE.keys()


def test_a_pressed_button_is_told_in_one_plain_line():
    result = SimpleNamespace(card=None, ui={"type": "act", "name": "Dance"}, fact="Just now on the page: pressed Dance")
    assert spoken.answer([result], "en-IN") == ["Done: Dance."]

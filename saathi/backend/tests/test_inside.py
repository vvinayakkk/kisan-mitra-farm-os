"""Mitra knows what is open inside a page, and a spoken day opens that day and no other."""

import json
from datetime import date

import pytest

from app.agent import instant, prompt, spoken, tools, touch
from app.agent.turn import Turn

BOX = json.dumps(
    {"box": "Add work", "fields": [["Day", "2027-01-13"], ["Time", "07:00"]], "picked": [], "chosen": ["Week"]}
)


@pytest.fixture(autouse=True)
def winter(monkeypatch):
    monkeypatch.setattr(instant, "today", lambda: date(2026, 12, 29))


def context(said, page="calendar", screen="calendar", inside="", controls=()):
    return tools.Context(
        None, {"id": "u"}, {"crops": [], "fields": [], "tasks": []}, "en-IN", screen, said,
        page=page, controls=touch.read(json.dumps(controls)), inside=touch.opened(inside),
    )  # fmt: skip


@pytest.mark.parametrize(
    "said",
    ["open 3rd jan task", "open the third of january", "open 3 January", "go to Jan 3", "3 जनवरी का काम खोलो", "तीन जनवरी खोलो",
     "३ जानेवारी उघड", "ஜனவரி 3 வேலை திற", "teen january kholo", "ஜனவரி மூன்று திற", "January third open", "3rd January", "show me third January"],
)  # fmt: skip
def test_a_spoken_day_opens_that_day(said):
    assert Turn._quick(context(said), False).actions == [
        {"type": "open_screen", "screen": "calendar", "day": "2027-01-03"}
    ]


@pytest.mark.parametrize(
    "said, day",
    [
        ("twenty first january", 21),
        ("thirteenth jan", 13),
        ("23rd jan", 23),
        ("thirtieth january", 30),
        ("ஜனவரி மூன்றுக்கு", 3),
        ("జనవరి మూడు", 3),
    ],
)
def test_days_in_words(said, day):
    assert instant.named_day(said) == date(2027, 1, day)


@pytest.mark.parametrize(
    "said",
    [
        "remind me to spray on 3 January",
        "move it to 3 January",
        "sold onion on 3 january",
        "what is on 3 january",
        "open the diary of 3 january",
    ],
)
def test_other_work_on_a_day_does_not_open_the_calendar(said):
    found = Turn._quick(context(said), False)
    assert not found or not any(action.get("day") and action["type"] == "open_screen" for action in found.actions)


async def test_a_button_of_another_day_is_never_pressed():
    rows = [
        {"id": n, "kind": "button", "label": f"Add work on {n} January", "day": f"2027-01-{n:02d}"} for n in (3, 13)
    ]
    result = await touch.use_screen(context("put work on 3rd jan", controls=rows), steps=[{"id": 13}])
    assert result.ui["steps"] == [{"id": 3}]
    with pytest.raises(LookupError):
        await touch.use_screen(context("put work on 5th jan", controls=rows), steps=[{"id": 13}])


def test_the_open_box_is_told():
    ctx = context("where is it", inside=BOX)
    assert "Add work" in prompt._page_text(ctx) and "2027-01-13" in prompt._page_text(ctx)
    card = {
        "kind": "here",
        "status": "done",
        "data": {"screen": "calendar", "crop": "", "items": [], "can": [], "been": [], "inside": ctx.inside},
    }
    for language in ("en-IN", "hi-IN", "ta-IN", "od-IN"):
        told = " ".join(spoken.lines(card, language))
        assert "Add work" in told and "13" in told


@pytest.mark.parametrize("raw", ["", "x", "[]", '{"box": 3, "fields": [1, ["a"]], "chosen": [null]}'])
def test_odd_page_state_is_harmless(raw):
    touch.inside(touch.opened(raw))


@pytest.mark.parametrize(
    "said, part",
    [("Press add work on the 13th of January", "add"), ("add work on 13 january", "add"), ("open 13 jam", None)],
)
def test_adding_work_on_a_day_opens_that_box(said, part):
    rows = [{"id": 1, "kind": "button", "label": "Add work"}]
    [action] = Turn._quick(context(said, controls=rows), False).actions
    assert (action["day"], action.get("part")) == ("2027-01-13", part)


def test_named_work_on_a_day_is_left_to_be_saved():
    rows = [{"id": 1, "kind": "button", "label": "Add work"}]
    found = Turn._quick(context("add work spray neem oil on wheat field on 13 january", controls=rows), False)
    assert not found or found.actions[0].get("part") != "add"


def test_open_names_a_button_of_the_page():
    rows = [
        {"id": 1, "kind": "button", "label": "Add expense"},
        {"id": 2, "kind": "button", "label": "Remove all", "danger": True},
    ]
    ctx = context("open the add expense box", page="money", screen="money", controls=rows)
    assert Turn._quick(ctx, False).actions == [{"type": "use_screen", "steps": [{"id": 1}]}]
    assert touch.unlocked("open remove all", ctx.controls) is None


async def test_work_without_a_name_is_asked_for_not_saved():
    result = await tools.run(
        context("add work on 13 january"), {"type": "add_task", "title": "Work", "day": "2027-01-13"}
    )
    assert result.ui["view"] == "add:2027-01-13"


@pytest.mark.parametrize(
    "said", ["Where are we now?", "what is open here", "which day is open", "अभी क्या खुला है", "நாம் இப்போ எங்கே இருக்கிறோம்"]
)
def test_where_things_stand_is_read_from_the_page(said):
    assert Turn._quick(context(said, inside=BOX), False).actions[0]["type"] == "where_am_i"


@pytest.mark.parametrize(
    "said, part",
    [("open the add expense box", "expense"), ("खर्च जोड़ने वाला बॉक्स खोलो", "expense"), ("open add income", "income")],
)
def test_the_money_boxes_open_by_name(said, part):
    [action] = Turn._quick(context(said, page="money", screen="money"), False).actions
    assert (action["screen"], action["part"]) == ("money", part)

from datetime import date

import pytest

from app.agent import life
from app.agent.life import slip
from app.services.life import haggle


@pytest.mark.parametrize(
    "said, quantity, rate, paid",
    [
        ("I sold 20 quintal onion at 1500, got 27000", 20, 1500, 27000),
        ("मैंने 10 क्विंटल टमाटर 1800 में बेचा, 16500 मिले", 10, 1800, 16500),
        ("onion 27000 paid for 20 quintal at 1500", 20, 1500, 27000),
    ],
)
def test_a_spoken_sale_becomes_a_slip(said, quantity, rate, paid):
    found = slip(said, {"type": "add_money"})
    assert (found["type"], found["quantity"], found["rate"], found["paid"]) == ("check_bill", quantity, rate, paid)


def test_words_without_a_crop_stay_as_they_were():
    action = {"type": "add_money", "amount": 500}
    assert slip("500 and 200", action) is action


def test_each_trader_starts_at_his_own_price():
    offers = [
        haggle.start("onion", 2000, "Pune", date(2026, 12, 1), who=who)["offer"] for who in ("kind", "sharp", "tough")
    ]
    assert offers == sorted(offers, reverse=True) and len(set(offers)) == 3


def test_every_page_names_real_tools():
    from app.agent import tools

    names = {name for text in life.PAGE_WORK.values() for name in tools.TOOLS if name in text}
    assert {"check_bill", "field_health", "change_family", "lesson", "farm_radio"} <= names


def test_the_words_on_a_page_button_press_that_button():
    from types import SimpleNamespace

    from app.agent.turn import Turn

    button = {"id": "b1", "kind": "button", "label": "Protect my crop", "danger": False, "off": False}
    ctx = SimpleNamespace(
        said="protect my crop", page="near", screen="near", focus="", step=0, controls=[button], crop=""
    )
    found = Turn._quick(ctx, False)
    assert found.actions == [{"type": "use_screen", "steps": [{"id": "b1"}]}]

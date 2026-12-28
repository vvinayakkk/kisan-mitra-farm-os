"""The farmer's own words decide amounts, days, causes and what may be deleted."""

from datetime import date, timedelta

import pytest

from app.agent import heard, instant, life, tools
from app.agent.lexicon import has
from app.core.clock import today


@pytest.mark.parametrize(
    "said, want",
    [
        (
            "sold 20 quintal onion at 1500, commission 600, loading 300, got 27000",
            {"quantity": 20, "rate": 1500, "commission": 600, "loading": 300, "paid": 27000},
        ),
        (
            "20 क्विंटल प्याज 1500 में बेचा, 600 कमीशन, 300 हमाली, 27000 मिले",
            {"quantity": 20, "rate": 1500, "commission": 600, "loading": 300, "paid": 27000},
        ),
        ("sold 500 kg tomato at 18 rupees", {"quantity": 5, "rate": 1800}),
        ("onion 20 quintal at 1500 commission 600", {"quantity": 20, "rate": 1500, "commission": 600}),
    ],
)
def test_every_figure_of_a_slip_has_its_place(said, want):
    found = heard.slip(said)
    assert {key: value for key, value in found.items() if key not in ("type", "crop")} == want


def test_a_slip_without_a_rate_is_not_guessed():
    assert heard.slip("20 quintal onion, got 27000") is None


@pytest.mark.parametrize(
    "said, cause, share, hours",
    [
        ("hail broke half of my wheat 5 hours ago", "hail", 50, 5),
        ("नीलगाय ने 70 प्रतिशत गेहूं खा लिया", "animals", 70, None),
        ("no rain for two months, the whole crop dried up", "drought", 100, None),
        ("insects ate my cotton", "pest", None, None),
        ("ओले गिरे 3 दिन पहले", "hail", None, 72),
        ("the field is under water", "flood", None, None),
    ],
)
def test_a_loss_is_what_the_farmer_said(said, cause, share, hours):
    found = heard.loss(said, {"type": "report_loss", "cause": "landslide", "share": 33, "hours_ago": 1})
    assert (found["cause"], found.get("share"), found.get("hours_ago")) == (cause, share, hours)


@pytest.mark.parametrize(
    "said, bare",
    [
        ("remove that", True), ("cancel the last one", True), ("इसे हटा दो", True), ("वो रद्द करो", True),
        ("ते रद्द कर", True), ("ওটা বাদ দাও", True), ("તે રદ કરો", True), ("ਉਹ ਹਟਾ ਦਿਓ", True),
        ("remove the onion alert", False), ("delete the wheat task", False), ("don't remove it", False),
        ("प्याज का अलर्ट हटा दो", False),
    ],
)  # fmt: skip
def test_a_removal_without_a_name_means_the_last_thing(said, bare):
    assert heard.bare_removal(said) is bare


@pytest.mark.parametrize(
    "said, back",
    [
        ("delete all? no, don't", True), ("don't delete it", True), ("मत हटाओ", True), ("हटाओ मत", True),
        ("delete all tasks", False), ("no, delete the wheat one", False), ("remove the onion alert", False),
    ],
)  # fmt: skip
def test_a_request_can_be_taken_back(said, back):
    assert heard.refused(said) is back


def test_a_cost_has_the_day_and_kind_that_were_spoken():
    found = heard.entry("yesterday I spent 600 on diesel", {"type": "add_money", "kind": "expense", "category": "seed"})
    assert found["category"] == "diesel"
    assert found["day"] == (today() - timedelta(days=1)).isoformat()


def test_a_cost_still_to_come_is_work():
    found = heard.entry("I will buy seeds for 600 tomorrow", {"type": "add_money", "kind": "expense", "amount": 600})
    assert found["type"] == "add_task"


def test_money_is_never_shown_to_family_unless_it_was_said():
    ask = {"type": "invite_family", "name": "Ravi", "sees": ["work", "money"]}
    assert heard.settle("add my son Ravi", "family", ask)["sees"] == ["work"]
    assert "money" in heard.settle("let Ravi see the accounts", "family", ask)["sees"]


@pytest.mark.parametrize(
    "said, code",
    [
        ("the code is AB23CD45", "AB23CD45"),
        ("A B 2 3 C D 4 5", "AB23CD45"),
        ("my tomato is sick", ""),
        ("spent 45000000", ""),
    ],
)
def test_a_join_code_is_heard(said, code):
    assert life.family_code(said) == code


@pytest.mark.parametrize("said", ["नको", "வேண்டாம்", "no", "નહીં", "ଦରକାର ନାହିଁ", "not dry"])
def test_no_is_understood(said):
    assert has("not", said)


def test_mix_is_the_same_sum_as_the_page():
    assert life.mix_of(400, "acre", 2) == {"total": 800, "pumps": 27, "each": 29.6}
    assert life.mix_of(2, "litre", 1)["total"] == 400


def test_a_sale_offer_goes_on_the_market():
    found = instant.match("sell 5 quintal tomato at 1800", False)
    assert found and found.actions == [
        {
            "type": "post_listing", "kind": "sell", "item": "Tomato", "quantity": 5, "unit": "quintal",
            "price": 1800, "per": "quintal",
        }
    ]  # fmt: skip
    asked = instant.match("should I sell 5 quintal tomato at 1800", False)
    assert not asked or asked.actions[0]["type"] != "post_listing"


def test_a_maund_is_not_a_quintal():
    found = heard.settle("વીસ મણ ઘઉં વેચવા છે ભાવ પાંચસો રૂપિયા", "exchange", {"type": "post_listing", "unit": "quintal"})
    assert found["unit"] == "mann"


def test_a_correction_keeps_its_nested_values():
    want = {"type": "change_last", "changes": {"amount": 900}}
    assert tools.plain({"type": "change_last", "changes": {"amount": 900}}) == want
    assert tools.plain({"type": "change_last", "amount": 900}) == want


def test_a_named_weekday_is_counted_by_the_app():
    found = heard.settle("push the second one to Friday", "calendar", {"type": "change_task", "day": "2020-01-01"})
    assert date.fromisoformat(found["day"]).weekday() == 4
    assert date.fromisoformat(found["day"]) >= today()


def test_only_a_plain_wish_leaves_the_truck():
    def said(words: str) -> str:
        found = life.asked(tools.Context(None, {}, {"crops": [], "tasks": []}, "en-IN", said=words, page="truck"))
        return (found or {}).get("type", "")

    assert said("leave the truck") == "join_truck"
    assert said("don't leave the truck") != "join_truck"
    assert said("how do I leave the truck") != "join_truck"

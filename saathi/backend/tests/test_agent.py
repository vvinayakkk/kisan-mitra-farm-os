"""Checks for what farmers say most often. No network: the model and the outside services are never called."""

import asyncio
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.agent import instant, manage, prompt, scene, spoken, tools, touch
from app.agent.lexicon import has
from app.agent.splitter import ReplySplitter
from app.agent.turn import LOST, Turn, numbers, true_to
from app.core.clock import today
from app.domain import crops
from app.providers.sarvam_chat import arrange
from app.services import doctor, exchange
from app.services.market import Market

APP = Path(__file__).parent.parent / "app"
WEB = APP.parent.parent / "web" / "src" / "locales"
CODES = ["hi", "mr", "bn", "ta", "te", "kn", "ml", "gu", "pa", "od"]


def actions(text: str) -> list[dict]:
    found = instant.match(text, False)
    return found.actions if found else []


@pytest.mark.parametrize(
    ("text", "kind"),
    [
        ("where am I", "where_am_i"),
        ("मैं कहाँ हूँ", "where_am_i"),
        ("add some dummy data", "add_samples"),
        ("delete all the dummy data", "clear_samples"),
        ("डमी डेटा हटा दो", "clear_samples"),
        ("how reliable is this data", "show_trust"),
        ("இந்த தகவலை நம்பலாமா", "show_trust"),
        ("fill the PM Kisan form", "fill_form"),
        ("remove the last thing", "undo_last"),
    ],
)
def test_said_once_done_at_once(text: str, kind: str) -> None:
    assert [action["type"] for action in actions(text)] == [kind]


def test_dates_and_weekdays() -> None:
    [crop] = actions("मैंने 5 दिसंबर को 3 एकड़ में गेहूँ बोया")
    assert crop["type"] == "start_crop" and crop["sown"].endswith("-12-05") and crop["acres"] == 3
    [task] = actions("बुधवार को सुबह 6 बजे पानी देने की याद दिलाना")
    ahead = (2 - today().weekday()) % 7
    assert task["day"] == (today() + timedelta(days=ahead)).isoformat() and task["time"] == "06:00"
    assert "बुधवार" not in task["title"]
    [sown] = instant.rescue("મેં 10 નવેમ્બરે 2 વીઘામાં ચણા વાવ્યા હતા")
    assert sown["sown"].endswith("-11-10")


def test_crop_names_in_any_spelling() -> None:
    assert {crops.resolve(name) for name in ("गेहूं", "गेहूँ", "गेहू", "wheat")} == {"wheat"}
    assert crops.resolve("আমার") is None


def test_broken_model_json_still_gives_every_action() -> None:
    splitter = ReplySplitter()
    splitter.feed('{"actions":[{"type":"add_diary","text":"a"},{"type":"add_task","title":"b"}\n###\nDone.')
    raw = splitter.actions()
    rows = raw.get("actions") if isinstance(raw, dict) else raw
    assert [row["type"] for row in rows] == ["add_diary", "add_task"]


@pytest.mark.parametrize("line", ["Sorry, I could not understand.", "I didn't get that", "माफ करें, समझ नहीं आया"])
def test_dead_end_replies_are_dropped(line: str) -> None:
    assert LOST.search(line)


@pytest.mark.parametrize("code", CODES)
def test_every_language_is_complete(code: str) -> None:
    for folder, spare in ((WEB, 0), (APP / "agent" / "phrases", 0), (APP / "domain" / "words", 8)):
        source = json.loads((folder / "en.json").read_text(encoding="utf-8"))
        table = json.loads((folder / f"{code}.json").read_text(encoding="utf-8"))
        assert len(set(source) - set(table)) <= spare, (folder.name, sorted(set(source) - set(table))[:5])


def test_spoken_numbers() -> None:
    assert spoken.money(8014347) == "80,14,347"
    assert spoken.day("en-IN", today().isoformat()) == spoken.say("en-IN", "today")


@pytest.mark.parametrize(
    "text",
    [
        "delete the rope reminder",
        "प्याज का भाव अलर्ट हटा दो",
        "remind me to remove weeds tomorrow",
        "send onion price on whatsapp",
        "move the rope reminder to Sunday",
    ],
)
def test_removing_or_sharing_is_never_guessed(text: str) -> None:
    """These once made a new reminder or showed a price instead."""
    assert actions(text) == []


def test_picks_the_thing_the_farmer_named() -> None:
    rows = [{"title": "Water onion", "crop": "onion"}, {"title": "Buy rope"}, {"crop": "wheat", "amount": 1200.0}]
    assert manage.pick(rows, "the rope reminder")[0] == rows[1]
    assert manage.pick(rows, "प्याज")[0] == rows[0]
    assert manage.pick(rows, "1,200")[0] == rows[2]
    assert manage.pick(rows, "tractor") == []


PAGE = [
    {"id": 1, "kind": "button", "label": "Sell"},
    {"id": 2, "kind": "button", "label": "Where to sell"},
    {"id": 3, "kind": "number", "label": "Price", "value": "", "options": []},
    {"id": 4, "kind": "button", "label": "Remove", "near": "Onion"},
    {"id": 5, "kind": "button", "label": "Remove", "near": "Wheat"},
    {"id": 6, "kind": "script", "label": "bad"},
]


def test_presses_the_button_that_was_named() -> None:
    rows = touch.read(json.dumps(PAGE))
    assert [row["id"] for row in rows] == [1, 2, 3, 4, 5]
    assert touch.direct("press the where to sell button", rows)["steps"] == [{"id": 2}]
    assert touch.direct("tap sell", rows)["steps"] == [{"id": 1}]
    assert touch.direct("press remove", rows) is None
    assert touch.direct("sell my onion", rows) is None
    assert touch.read("not json") == []


def test_spoken_figures_must_come_from_the_facts() -> None:
    known = numbers("Onion ₹1,577 at Kurnool, 4.942 acre")
    assert true_to("प्याज १,५७७ रुपये", known)
    assert not true_to("Onion is 1,900 rupees", known)
    assert true_to("about 5 acres", known)


def test_a_claim_without_an_action_is_caught() -> None:
    def heard(reply: str, said: str) -> bool:
        splitter = ReplySplitter()
        splitter.feed(reply)
        return Turn._empty(SimpleNamespace(step=0, said=said), splitter)

    lie = '{"actions":[]}\n###\nI removed your onion listing.'
    assert heard(lie, "take down my onion listing")
    assert heard("I removed it.", "delete the onion reminder")
    assert not heard('{"actions":[{"type":"remove","what":"listing"}]}\n###\n', "take down my onion listing")
    assert not heard(lie, "why do leaves turn yellow")


def test_reminders_stay_ahead_and_dates_keep_their_weekday() -> None:
    at = datetime(2026, 12, 25, 11, 25)
    day, tomorrow = at.date(), date(2026, 12, 26)
    assert tools.upcoming(day, None, at, "weekly") == (date(2027, 1, 1), "07:00")
    assert tools.upcoming(day, None, at) == (day, "12:00")
    assert tools.upcoming(day, "07:00", at) == (tomorrow, "07:00")
    assert tools.upcoming(day, "18:00", at) == (day, "18:00")
    assert tools.upcoming(tomorrow, None, at) == (tomorrow, "07:00")
    assert prompt.dated("weed 2026-12-26 07:00", day) == "weed tomorrow, Saturday 26 December 07:00"


def test_spare_model_gets_one_system_message_and_one_question() -> None:
    talk = [
        {"role": role, "content": role[0] + str(n)}
        for n, role in enumerate(("system", "user", "assistant", "system", "user"))
    ]
    first, asked = arrange(talk)
    assert first["role"] == "system" and first["content"].index("u1") < first["content"].index("s3")
    assert asked == talk[-1]
    assert arrange([talk[1]]) == [talk[1]]


def test_a_sent_form_is_not_sent_again() -> None:
    def page(*labels: str) -> list[dict]:
        return touch.read(
            json.dumps([{"id": n, "kind": "button", "label": label} for n, label in enumerate(labels, 1)])
        )

    def ctx(controls: list[dict], before: str) -> SimpleNamespace:
        return SimpleNamespace(controls=controls, step=2, before=before, said="post my rotavator")

    done = "pressed Post (3); set Item to rotavator; pressed Send (12)"
    again = asyncio.run(touch.use_screen.__wrapped__(ctx(page("Sell", "Post"), done), [{"id": 2}]))
    assert again.ui is None and again.fact.startswith("Finished")
    held = asyncio.run(touch.use_screen.__wrapped__(ctx(page("Item", "Send it"), done), [{"id": 2}]))
    assert held.ui


def test_a_list_is_accepted_where_words_are_expected() -> None:
    kept = {}

    async def fake(ctx: object, livestock: str = "") -> tools.Result:
        kept["livestock"] = livestock
        return tools.Result(fact="saved")

    tools.TOOLS["fake"] = fake
    try:
        asyncio.run(tools.run(SimpleNamespace(said=""), {"type": "fake", "livestock": ["3 cows", "1 goat"]}))
    finally:
        del tools.TOOLS["fake"]
    assert kept == {"livestock": "3 cows, 1 goat"}
    empty = ReplySplitter()
    empty.feed('{"actions":[{"type":"update_profile"}]}\n###\nYour profile is updated.')
    assert Turn._empty(SimpleNamespace(step=0, said="fill my village as Niphad"), empty)


def test_saved_price_days_extend_the_price_line(tmp_path: Path) -> None:
    def rows(day: str, price: int) -> list[dict]:
        one = {"arrival_date": day, "commodity": "Onion", "state": "Maharashtra", "district": "Nashik"}
        return [
            {**one, "market": f"M{n}", "min_price": price, "max_price": price, "modal_price": price} for n in range(3)
        ]

    late, early = (today() - timedelta(days=n) for n in (1, 2))

    class Days:
        files = {f"days/{late}": rows(f"{late:%d/%m/%Y}", 200), f"days/{early}": rows(f"{early:%d/%m/%Y}", 100)}
        reads = 0

        async def names(self, after: str) -> dict[str, str]:
            return dict.fromkeys(self.files, "1")

        async def load(self, name: str) -> list[dict]:
            self.reads += 1
            return self.files[name]

    days = Days()
    market = Market(path=tmp_path / "none.db", days=days)
    assert asyncio.run(market.refresh()) == 6
    asyncio.run(market.refresh(force=True))
    assert days.reads == 2
    assert market.freshness()["as_of"] == late.isoformat()
    onion = market._crop_ids["Onion"]
    assert [point[3] for point in sorted(market._state_days(onion, "Maharashtra"))] == [100, 200]
    assert market._crop_quotes(onion)[0]["spark"] == [100, 200]


def test_a_source_page_matches_the_crop() -> None:
    assert "tomato" in doctor.match("early blight", "tomato")["source"]["name"]
    assert "potato" in doctor.match("early blight", "potato")["source"]["name"]


def test_a_near_name_is_not_the_same_disease() -> None:
    assert doctor.match("Bacterial spot", "tomato") is None
    assert doctor.match("Brown spot", "rice") is None
    assert doctor.match("Leaf mold", "tomato") is None
    assert doctor.match("Aphids", "wheat")["id"] == "wheat_aphid"
    assert doctor.match("Tomato yellow leaf curl virus", "tomato")["id"] == "tomato_leafcurl"
    assert all(doctor.match(d["name"], crop)["id"] == d["id"] for d in doctor.DISEASES for crop in d["crops"])


def test_boxes_are_undone_from_the_longer_side() -> None:
    head = (
        b"\xff\xd8\xff\xe0\x00\x04\x00\x00\xff\xc0\x00\x11\x08" + (860).to_bytes(2) + (1020).to_bytes(2) + b"\x00" * 12
    )
    wide, tall = doctor.stretch(head)
    assert wide == 1 and round(510 * tall) == 605
    assert doctor.stretch(b"not a photo") == (1.0, 1.0)
    assert round(doctor._box({"bbox_2d": [400, 480, 600, 540]}, wide, tall)["y"]) == 569


def test_every_character_exists_on_the_phone_and_can_be_chosen_by_voice():
    code = (WEB.parent / "components" / "friends.ts").read_text(encoding="utf-8")
    listed = code.split("FRIENDS = [")[1].split("]")[0]
    assert [name.strip(" '") for name in listed.split(",")] == list(tools.FRIENDS)

    async def put(_: str, doc: dict) -> dict:
        return doc

    user = {"id": "u"}
    ctx = SimpleNamespace(c=SimpleNamespace(store=SimpleNamespace(put=put)), user=user)
    assert asyncio.run(tools.run(ctx, {"type": "set_friend", "friend": "bholu"})).ui is None and "friend" not in user
    user["friend"] = "mitra"
    result = asyncio.run(tools.run(ctx, {"type": "set_friend", "friend": "bholu"}))
    assert result.ui == {"type": "friend", "friend": "bholu"} and user["friend"] == "bholu"
    assert asyncio.run(tools.run(ctx, {"type": "set_friend"})).ui["friend"] == "mitra"
    assert asyncio.run(tools.run(ctx, {"type": "set_friend", "friend": "all"})).ui["view"] == "friend"
    assert asyncio.run(tools.run(ctx, {"type": "set_friend", "friend": "play"})).ui["screen"] == "play"
    assert asyncio.run(tools.run(ctx, {"type": "set_friend", "scarf": False})).ui == {
        "type": "friend",
        "friend": "mitra",
        "scarf": False,
    }
    assert user["scarf"] is False
    assert spoken.answer([result], "hi-IN") == [spoken.say("hi-IN", "friend")]


def test_amounts_spoken_in_words():
    heard = {
        "बाईस सौ रुपये खाद पर खर्च किए": 2200, "दो हजार पांच सौ रुपये डीजल पर खर्च": 2500, "twenty two hundred spent on seed": 2200,
        "1,200 spent on urea": 1200, "sold 5 quintal onion at 1500": 7500, "I sold 5 quintal tomato for 7500": 7500,
    }  # fmt: skip
    assert {text: instant.money(instant.clean(text))["amount"] for text in heard} == heard


def test_drawings_are_always_safe_to_show():
    drawn = scene.tidy(
        {
            "title": "x",
            "look": "pie",
            "items": [{"label": "a", "value": "₹1,200", "to": [2, 9]}, "b", {"note": "no label"}],
        }
    )
    assert drawn["look"] == "" and drawn["items"][0]["value"] == 1200 and drawn["items"][0]["to"] == [2]
    assert scene.MORE.search("इसे विस्तार से समझाओ") and not scene.MORE.search("tomato price today")


def test_a_total_is_not_multiplied_again():
    def amount(said: str, wrote: int) -> float:
        action = {"type": "add_money", "kind": "income", "amount": wrote}
        return Turn._right_amount(SimpleNamespace(said=said), action)["amount"]

    assert amount("मैंने 5 क्रेट टमाटर 3000 रुपये में बेचे", 15000) == 3000
    assert amount("I sold 5 crates tomato for 3000 rupees", 15000) == 3000
    assert amount("sold 5 crates tomato, 1200 each", 6000) == 6000


def test_price_unit_is_never_a_currency():
    assert exchange.unit_of({"per": "₹", "unit": "quintal"}) == "quintal"
    assert exchange.unit_of({"per": "", "unit": "kg"}) == "kg"
    assert exchange.unit_of({"per": "hour", "unit": ""}) == "hour"


def test_an_old_price_says_its_day_and_the_total():
    best = {"name": "Lasalgaon", "modal": 1700, "net": 1600, "day": (today() - timedelta(days=5)).isoformat()}
    card = {"kind": "sell", "status": "done", "data": {"crop": "onion", "best": best, "advice": "sell", "quantity": 20, "asked": True}}  # fmt: skip
    said = " ".join(spoken.lines(card, "en-IN"))
    assert spoken.dated(card) and "This price is from" in said and "32,000" in said


def test_brown_spots_match_the_disease_with_brown_spots():
    for said in ("brown spots on tomato leaves", "टमाटर के पत्तों पर भूरे धब्बे हैं"):
        assert has("sick", said) and doctor.search(said, "tomato")[0]["name"] == "Early blight"

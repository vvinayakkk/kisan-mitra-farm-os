import asyncio
import json
import struct
from dataclasses import replace
from datetime import timedelta
from pathlib import Path

import pytest

from app.agent import life, prompt, spoken, tools, trail, turn
from app.core.clock import iso_now, now, today
from app.services import farm
from app.services.life import around, bills, family, haggle, labels, losses, replay, satellite, school, trucks

WEB = Path(__file__).parents[2] / "web/src"
PAGES = (
    "claim",
    "bill",
    "haggle",
    "label",
    "health",
    "near",
    "walk",
    "radio",
    "talk",
    "story",
    "truck",
    "family",
    "school",
)
VOICE = {
    "claim": {"report_loss", "claim_reported", "show_losses"},
    "bill": {"check_bill"},
    "haggle": {"bargain"},
    "label": {"check_label", "mix_dose"},
    "health": {"field_health"},
    "near": {"disease_near", "protect_crop"},
    "walk": {"walk", "walk_pin"},
    "radio": {"farm_radio"},
    "talk": {"crop_talk"},
    "story": {"season_story", "look_back"},
    "truck": {"show_trucks", "share_truck", "join_truck"},
    "family": {"show_family", "invite_family", "join_family", "change_family"},
    "school": {"lesson"},
}


class Store:
    def __init__(self):
        self.rows = {}

    async def get(self, collection, doc_id):
        return self.rows.get((collection, doc_id))

    async def put(self, collection, doc):
        self.rows[collection, doc["id"]] = {"created_at": iso_now(), **doc}
        return self.rows[collection, doc["id"]]

    async def delete(self, collection, doc_id):
        self.rows.pop((collection, doc_id), None)

    async def find(self, collection, *, user_id=None, status=None, limit=100):
        return [
            row
            for (name, _), row in self.rows.items()
            if name == collection and user_id in (None, row.get("user_id")) and status in (None, row.get("status"))
        ][:limit]


class Market:
    def quotes(self, crop, **_):
        return [
            {
                "name": "Lasalgaon",
                "modal": 2000,
                "day": today().isoformat(),
                "km": 30,
                "market_id": 1,
                "state": "Maharashtra",
                "week": 3,
                "spark": [],
            }
        ]

    def outlook(self, crop, *_):
        return {"best": self.quotes(crop)[0]}

    def history(self, crop, **_):
        return [
            {
                "day": (today() - timedelta(days=n)).isoformat(),
                "min": 1800,
                "max": 2200,
                "modal": 2000 if n > 40 else 2600,
            }
            for n in range(120, -1, -1)
        ]


class Box:
    def __init__(self):
        self.store, self.market = Store(), Market()


USER = {
    "id": "u1",
    "name": "Asha",
    "lat": 20.1,
    "lon": 74.1,
    "crops": ["wheat"],
    "state": "Maharashtra",
    "land_acres": 2,
}


def context(box, language="hi-IN", **more):
    kept = asyncio.run(farm.snapshot(box.store, USER))
    return tools.Context(box, dict(USER), kept, language, **more)


def run(ctx, name, **values):
    return asyncio.run(tools.run(ctx, {"type": name, **values}))


def test_every_page_is_known_to_app_and_voice():
    """A page added on one side only fails here: routes, page names, voice tools and cards must match."""
    state = (WEB / "state.tsx").read_text(encoding="utf-8")
    app = (WEB / "App.tsx").read_text(encoding="utf-8")
    cards = (WEB / "components/Cards.tsx").read_text(encoding="utf-8")
    hub = (WEB / "components/FeatureHub.tsx").read_text(encoding="utf-8")
    phrases = spoken.table("en")
    for page in PAGES:
        assert page in tools.SCREENS and f"page_{page}" in phrases and page in trail.PURPOSE and page in trail.ASKS
        assert f"'{page}'" in state and f" {page}:" in app and f"['{page}'," in hub
        assert VOICE[page] <= set(tools.TOOLS), page
    routes = set(state.split("export type Route =")[1].split("\n\n")[0].replace("|", " ").replace("'", " ").split())
    assert {route for route in routes if route.isalpha()} >= set(PAGES)
    for kind in (
        "loss",
        "bill",
        "label",
        "haggle",
        "radio",
        "croptalk",
        "health",
        "warn",
        "walk",
        "trucks",
        "family",
        "lesson",
        "replay",
        "story",
    ):
        assert f"case '{kind}'" in cards, kind


def test_changing_tools_are_not_repeated():
    changes = {name for page in VOICE.values() for name in page} - tools.LOOKUPS
    assert changes == turn.LIFE


def test_prompt_fits_the_model():
    assert len(prompt.system("hi-IN")) / 4 < 6000


def test_banned_names_are_whole_names():
    assert labels.law(["Phorate 10% CG"])[0]["banned"]
    assert not labels.law(["Paraquat dichloride 24% SL"])
    assert labels.law(["Methyl Parathion 2% DP"])[0]["name"] == "Methyl parathion"


def test_label_levels():
    old = labels.check({"photo": True, "kind": "seed", "expiry": "2020-01", "crops": ["wheat"]}, ["wheat"])
    assert old["level"] == "stop"
    good = labels.check(
        {"photo": True, "kind": "seed", "expiry": f"{today().year + 1}-06", "crops": ["wheat"]}, ["wheat"]
    )
    assert good["level"] == "fine"
    limited = labels.check({"active": ["Monocrotophos 36% SL"]}, ["tomato"])
    assert limited["level"] == "stop"


def test_bill_finds_missing_money_and_low_rate():
    result = run(context(Box()), "check_bill", crop="onion", quantity=10, rate=1700, commission=500, paid=16000)
    flags = {row["kind"]: row for row in result.card["data"]["flags"]}
    assert flags["sum"]["amount"] == 500 and flags["rate"]["amount"] == -900
    assert result.card["undo"] and len(result.card["data"]["say"]) == 3


def test_trader_only_moves_by_the_rules():
    game = haggle.start("onion", 2000, "Lasalgaon", "2026-12-28")
    opening = game["offer"]
    for reason in ("quality", "bulk", "other_mandi"):
        game = haggle.answer(game, 2050, reason)
    assert opening < game["offer"] <= max(game["top"], 2050)
    assert haggle.answer(haggle.start("onion", 2000, "x", "y"), None, accept=True)["done"] == "deal"
    greedy = haggle.start("onion", 2000, "x", "y")
    for _ in range(4):
        greedy = haggle.answer(greedy, 9000)
    assert greedy["done"] == "walk"


def test_bargaining_by_voice_keeps_the_game():
    box = Box()
    run(context(box), "bargain", crop="onion")
    ctx = context(box, page="haggle", said="मेरा माल साफ है, 2700 दो")
    action = life.haggling(ctx)
    assert action["price"] == 2700 and action["reason"] == "quality"
    result = asyncio.run(tools.run(ctx, action))
    assert result.card["data"]["round"] == 1 and "₹" in result.card["data"]["say"][0]


def test_loss_clock():
    fresh = losses.view({"crop": "wheat", "at": now().isoformat(), "acres": 2, "share": 50}, 2500)
    assert 71 < fresh["left"] <= 72 and fresh["value"] > 0
    assert losses.view({"crop": "wheat", "at": (now() - timedelta(days=4)).isoformat()}, None)["left"] < 0


def npy(values, shape):
    head = str({"descr": "<f4", "fortran_order": False, "shape": shape}).encode()
    head += b" " * (64 - (10 + len(head)) % 64)
    return b"\x93NUMPY\x01\x00" + struct.pack("<H", len(head)) + head + struct.pack(f"<{len(values)}f", *values)


def test_greenness_skips_cloud_and_lifts_new_pictures():
    raw = npy([1400, 1400, 3400, 3400, 4, 9], (3, 1, 2))
    assert satellite.greenness(raw, "05.11") == [pytest.approx(0.714, abs=0.001), None]
    assert satellite.greenness(raw, "02.14")[0] == pytest.approx(0.417, abs=0.001)


def test_weak_side():
    size = 4
    cells = [0.2 if i < 8 else 0.7 for i in range(size * size)]
    reading = satellite.compare(
        {"cells": cells, "size": size, "mean": 0.45}, {"cells": [0.7] * 16, "size": size, "mean": 0.7}
    )
    assert reading["weak"] == "north" and reading["fell"] == "north" and reading["level"] == "fell"


def test_nearby_reports_hide_people():
    box = Box()
    for n in range(3):
        asyncio.run(
            box.store.put(
                "scans",
                {
                    "id": f"s{n}",
                    "user_id": f"f{n}",
                    "status": "saved",
                    "crop": "wheat",
                    "problem": "Yellow rust",
                    "lat": 20.2,
                    "lon": 74.2,
                },
            )
        )
    found = asyncio.run(around.reports(box.store, USER))
    assert found["rows"][0]["farmers"] == 3 and found["rows"][0]["level"] == "stop"
    assert not {"user_id", "lat", "lon", "name"} & set(found["rows"][0])


def test_truck_shares_and_privacy():
    box = Box()
    made = run(context(box), "share_truck", crop="onion", quantity=12)
    other = {**USER, "id": "u2", "name": "Ravi Patil"}
    pool = asyncio.run(trucks.join(box.store, other, made.card["data"]["rows"][0]["id"], 18))[1]
    view = trucks.shown(pool, other)
    assert sum(row["part"] for row in view["members"]) == pytest.approx(view["cost"], abs=2)
    assert "user_id" not in json.dumps(view) and all(row["part"] <= row["alone"] for row in view["members"])


def test_family_sees_only_what_was_shared():
    box = Box()
    child = {"id": "u2", "name": "Riya"}
    asyncio.run(box.store.put("users", dict(USER)))
    link = asyncio.run(family.invite(box.store, USER, "Riya", "daughter", ["work"]))
    asyncio.run(family.join(box.store, child, link["code"].lower()))
    shared = asyncio.run(family.view(box.store, child))["farms"][0]
    assert "tasks" in shared and "money" not in shared and "land" not in shared
    with pytest.raises(LookupError):
        asyncio.run(family.allowed(box.store, child, link["id"], "money"))
    with pytest.raises(LookupError):
        asyncio.run(family.join(box.store, {"id": "u3"}, link["code"]))
    with pytest.raises(LookupError):
        asyncio.run(family.change(box.store, child, link["id"], ["money"]))


def test_every_lesson_has_a_right_answer():
    from app.domain import crops

    for crop, info in crops.BY_ID.items():
        for stage in range(len(info["stages"])):
            for row in school.lessons(crop, stage, "en-IN"):
                assert row["quiz"], row["id"]
                for quiz in row["quiz"]:
                    assert len(set(quiz["options"])) == len(quiz["options"]) >= 2 and 0 <= quiz["answer"] < len(
                        quiz["options"]
                    )


def test_lesson_by_voice_earns_a_badge():
    box = Box()
    result = run(context(box, "en-IN"), "lesson", topic="cover")
    quiz = result.card["data"]["quiz"][0]
    answered = run(replace(context(box, "en-IN"), focus="school"), "lesson", answer=str(quiz["answer"] + 1))
    assert answered.card["data"]["right"] and answered.card["data"]["badge"]


def test_replay_uses_the_written_rate():
    entry = {
        "id": "e",
        "kind": "income",
        "category": "sale",
        "crop": "onion",
        "amount": 20000,
        "day": (today() - timedelta(days=60)).isoformat(),
        "text": "10 quintal × ₹2000",
    }
    row = replay.replay(Market(), USER, entry)
    assert row["quantity"] == 10 and row["best"]["gain"] == 6000


def test_walk_pins_become_work_and_can_be_undone():
    box = Box()
    run(context(box), "walk")
    ctx = context(box, page="walk", said="yahan पत्ते पीले हैं")
    assert life.walking(ctx)["kind"] == "sick"
    asyncio.run(tools.run(ctx, life.walking(ctx)))
    run(context(box), "walk_pin", kind="good", text="")
    done = run(context(box), "walk", do="finish")
    assert len(asyncio.run(box.store.find("tasks"))) == 1
    asyncio.run(tools.undo(box, done.card))
    assert not asyncio.run(box.store.find("tasks")) and not asyncio.run(box.store.find("entries"))


@pytest.mark.parametrize(
    ("said", "page", "focus", "kind"),
    [
        ("ok I accept", "home", "haggle", "bargain"),
        ("ok I accept", "home", "", None),
        ("the second one", "home", "school", "lesson"),
        ("मेरे आस पास कौन सा रोग है", "home", "", "disease_near"),
        ("Show my field from the satellite", "home", "", "field_health"),
        ("Mark my field on the satellite picture", "home", "", None),
    ],
)
def test_work_goes_on_from_the_last_card(said, page, focus, kind):
    ctx = tools.Context(None, {"id": "u"}, {"crops": [], "fields": []}, "en-IN", "voice", said, page=page, focus=focus)
    found = life.haggling(ctx) or life.answering(ctx) or life.asked(ctx)
    assert (found or {}).get("type") == kind


def test_a_banned_name_is_heard_in_every_script():
    for said in ("एंडोसल्फान डाल दूं क्या", "can I use endosulfan", "ఎండోసల్ఫాన్ వాడవచ్చా", "ਐਂਡੋਸਲਫਾਨ", "এন্ডোসালফান", "மோனோகுரோட்டோபாஸ்"):
        assert labels.heard(said), said
    for said in (
        "कल दवा डालनी है क्या",
        "what is the price of tomato today",
        "मेरे खेत में पानी कब दूं",
        "sold 20 quintal onion to Mahesh",
    ):
        assert not labels.heard(said), said


def test_a_banned_pesticide_and_the_news_need_no_model():
    for said, work in (
        ("can I use endosulfan", "check_label"),
        ("எண்டோசல்பான் மருந்து அடிக்கலாமா", "check_label"),
        ("आज की खेती की खबरें सुनाओ", "farm_radio"),
    ):
        assert life.asked(replace(context(Box()), said=said))["type"] == work, said
    for said in ("open the farm radio page", "I sprayed endosulfan yesterday", "write in my diary: bought endosulfan"):
        assert not life.asked(replace(context(Box()), said=said)), said


def test_a_mandi_stuck_on_a_wrong_price_gives_way_to_the_state():
    day = today() - timedelta(days=3)

    class Stuck:
        own = 4900

        def quotes(self, *_, **__):
            return [{"market_id": 1, "state": "Maharashtra", "name": "Kalyan"}]

        def history(self, _, *, market=None, **__):
            price = self.own if market else 2190
            return [{"day": day.isoformat(), "modal": price, "min": price, "max": price}]

    stuck = Stuck()
    assert bills.average(stuck, "onion", None, "Maharashtra", day)["price"] == 2190
    stuck.own = 2500
    assert bills.average(stuck, "onion", None, "Maharashtra", day)["name"] == "Kalyan"


def test_other_work_is_not_taken_as_the_next_step():
    def heard(page, said):
        ctx = replace(context(Box()), said=said, focus=page)
        return life.haggling(ctx) or life.walking(ctx) or life.answering(ctx)

    for page, said in (
        ("haggle", "share a truck for 12 quintal onion"),
        ("haggle", "I spent 500 on seed"),
        ("haggle", "ok add a task for the pump tomorrow"),
        ("walk", "remind me to remove the weeds tomorrow"),
        ("school", "sold 2 quintal onion"),
    ):
        assert not heard(page, said), said
    for page, said in (
        ("haggle", "2600 दो"),
        ("haggle", "ok I accept"),
        ("walk", "yellow leaves here"),
        ("school", "2"),
    ):
        assert heard(page, said), said

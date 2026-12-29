"""Questions are answered, never saved; the farmer's own facts reach the model."""

import asyncio
from datetime import date

import pytest
from test_inside import context

from app.agent import heard, instant, prompt, tools
from app.agent.turn import Turn

LOOK = {"type": "show_list", "what": "tasks"}


@pytest.mark.parametrize(
    "said",
    ["Tell me about my reminders", "tell me about my reminder.", "show my reminders", "read my reminders", "do I have any reminders",
     "what are my reminders?", "मेरे रिमाइंडर बताओ", "मेरे रिमाइंडर के बारे में बताओ", "माझे रिमाइंडर सांग", "என் நினைவூட்டல்கள் என்ன",
     "నా రిమైండర్లు చెప్పు", "ನನ್ನ ಜ್ಞಾಪನೆಗಳನ್ನು ಹೇಳು", "എന്റെ റിമൈൻഡറുകൾ പറയൂ", "আমার রিমাইন্ডার কী আছে", "મારા રિમાઇન્ડર બતાવો", "ਮੇਰੇ ਰਿਮਾਈਂਡਰ ਦੱਸੋ", "ମୋର ରିମାଇଣ୍ଡର କୁହ"],
)  # fmt: skip
def test_asking_about_reminders_lists_them(said):
    assert Turn._quick(context(said, page="home", screen="voice"), False).actions == [LOOK]


def test_a_reminder_question_keeps_its_day():
    [action] = Turn._quick(context("any reminders for tomorrow", page="home", screen="voice"), False).actions
    assert action["type"] == "show_list" and action["day"] > date.min.isoformat()


@pytest.mark.parametrize(
    "said, title",
    [("remind me to clean the pump tomorrow", "Clean the pump"), ("set a reminder to water the wheat at 6 pm", "Water the wheat"),
     ("add a reminder for Friday to buy seeds", "Buy seeds"), ("कल पानी देने की याद दिलाना", "पानी देने")],
)  # fmt: skip
def test_a_real_reminder_is_still_saved(said, title):
    [action] = Turn._quick(context(said, page="home", screen="voice"), False).actions
    assert (action["type"], action["title"]) == ("add_task", title)


@pytest.mark.parametrize(
    "said", ["What?", "what", "kya?", "क्या?", "काय?", "என்ன?", "ఏమిటి?", "I didn't get that", "sorry what?", "समझ नहीं आया"]
)
def test_what_alone_is_puzzlement(said):
    assert heard.puzzled(said) and heard.only_asks(said)


@pytest.mark.parametrize(
    "said", ["what should I do tomorrow", "how old am I", "do I have work today", "मेरी उम्र क्या है", "எனக்கு எத்தனை வேலை"]
)
def test_a_question_saves_nothing(said):
    assert heard.only_asks(said)


@pytest.mark.parametrize(
    "said",
    ["can you remind me to water the wheat", "I spent 500 on diesel", "I watered the wheat today", "my age is 23", "tell me when onion goes above 2500",
     "मैंने 500 का डीजल लिया", "Ramesh owes me 500", "water the wheat tomorrow"],
)  # fmt: skip
def test_telling_something_is_not_a_question(said):
    assert not heard.only_asks(said)


@pytest.mark.parametrize("title", ["Tell me about", "What", "About my", "क्या", "Show me the"])
def test_question_words_are_no_title(title):
    assert instant.heard_question(title)


def test_the_model_knows_age_dues_and_stock():
    ctx = context("how old am I")
    ctx.user |= {"name": "Ravi", "age": 22}
    ctx.farm |= {"entries": [], "alerts": [], "kept": [
        {"kind": "dues", "key": "a", "value": {"who": "Ramesh", "amount": 500, "way": "get"}},
        {"kind": "mk_stock", "key": "onion", "value": {"qty": 20}},
    ]}  # fmt: skip
    facts, _ = prompt.context(ctx, None, None, None)
    assert "'age': 22" in facts and "Ramesh owes the farmer ₹500" in facts and "20 quintal onion" in facts
    assert "never guess: gender" in facts


def test_saying_saved_without_saving_is_noticed():
    assert Turn._claims(context("my age is 23"), ["I have saved your age as 23."])
    assert not Turn._claims(context("how old am I"), ["Your age is saved as 23."])


def test_dates_and_hours_are_said_like_people_say_them():
    told = prompt.dated("Buy urea 2026-12-30 09:00; vet 2026-12-31 17:30; sprayed 2026-12-27", date(2026, 12, 29))
    assert told == (
        "Buy urea tomorrow, Wednesday 30 December 9 in the morning; vet in 2 days, Thursday 31 December 5:30 in the evening; "
        "sprayed 2 days ago, Sunday 27 December"
    )


@pytest.mark.parametrize("said", ["set a reminder", "set a reminder for Friday", "remind me", "रिमाइंडर लगा दो"])
def test_a_reminder_without_work_asks_for_it(said):
    [action] = Turn._quick(context(said, page="home", screen="voice"), False).actions
    assert (action["type"], action["title"]) == ("add_task", "reminder")


@pytest.mark.parametrize(
    "said", ["what is PM Kisan", "what is the KCC limit", "am I eligible for PM Kisan", "पीएम किसान क्या है"]
)
def test_a_named_scheme_is_looked_up_not_remembered(said):
    [action] = Turn._quick(context(said, page="home", screen="voice"), False).actions
    assert action["type"] == "find_scheme"


@pytest.mark.parametrize(
    "said",
    ["Ramesh paid me back 200", "रमेश ने 200 रुपये लौटा दिए", "I don't want to be reminded about the vet anymore", "What did I spray on onion and when",
     "How much profit can it give", "Which of them needs the least water", "What is a reminder", "what happens if I miss a reminder",
     "Can you explain what stage means in simple words", "Do you know my phone number", "If I sell all the onion today how much will I get"],
)  # fmt: skip
def test_what_a_keyword_would_get_wrong_goes_to_the_model(said):
    found = Turn._quick(context(said, page="home", screen="voice"), False)
    assert found is None or {a["type"] for a in found.actions} <= {"sell_advice", "show_list"}


@pytest.mark.parametrize(
    "said", ["Will onion price go up next month", "Which mandi gives the best price for onion", "क्या प्याज का भाव बढ़ेगा"]
)
def test_a_price_ahead_or_the_best_mandi_is_selling_advice(said):
    [action] = Turn._quick(context(said, page="home", screen="voice"), False).actions
    assert action == {"type": "sell_advice", "crop": "onion"}


@pytest.mark.parametrize(
    "said", ["If I sell all the onion I have today how much will I get", "घरी ठेवलेला कांदा आज विकला तर किती पैसे मिळतील"]
)
def test_a_sale_that_only_might_happen_is_a_question(said):
    assert heard.only_asks(said)


def test_a_friday_reminder_does_not_date_the_diesel():
    said = "मैंने 800 का डीजल लिया और शुक्रवार को बीज खरीदने की याद दिलाना"
    paid = {"type": "add_money", "kind": "expense", "amount": 800.0, "day": "2026-12-25"}
    assert "day" not in Turn._right_amount(context(said), paid)


def test_a_reply_that_starts_over_is_said_once():
    from app.agent.splitter import ReplySplitter

    whole = '{"actions":[]}\n###\nCover the beds.\n{"actions":[]}\n###\nCover the beds at night.'
    split, said = ReplySplitter(), ""
    for at in range(0, len(whole), 5):
        said += split.feed(whole[at : at + 5])
    assert (said + split.finish()).strip() == "Cover the beds."


def test_papers_mean_the_scheme_just_talked_about():
    talk = [{"role": "assistant", "text": "PM‑KISAN Samman Nidhi gives 6000 rupees a year."}]
    assert Turn._scheme_meant("Which papers will I need for it", talk) == "pm-kisan"
    assert Turn._scheme_meant("उसके लिए क्या कागज चाहिए", talk) == "pm-kisan"
    assert not Turn._scheme_meant("Which papers will I need for it", [])


@pytest.mark.parametrize(
    "said",
    ["Do I have anything tomorrow", "Do I have to do anything tomorrow", "Is there something to do tomorrow", "क्या मुझे कल कुछ करना है", "मला उद्या काही करायचं आहे का",
     "நாளை ஏதாவது வேலை இருக்கா", "రేపు ఏమైనా చేయాలా", "কাল কিছু করতে হবে", "કાલે કંઈ કરવાનું છે", "ನಾಳೆ ಏನಾದರೂ ಮಾಡಬೇಕಾ", "നാളെ എന്തെങ്കിലും ചെയ്യണോ",
     "ਕੱਲ੍ਹ ਕੁਝ ਕਰਨਾ ਹੈ", "କାଲି କିଛି କରିବାକୁ ଅଛି"],
)  # fmt: skip
def test_anything_to_do_reads_the_list(said):
    [action] = instant.understand(said)
    assert (action["type"], action["what"]) == ("show_list", "tasks")


@pytest.mark.parametrize("said", ["Do I have to do anything about the purple spots", "क्या मुझे प्याज में कुछ डालना है"])
def test_a_question_about_the_crop_is_not_the_task_list(said):
    assert not any(action["type"] == "show_list" for action in instant.understand(said) or [])


def test_money_left_and_age_ahead_are_worked_out_in_code():
    due = {
        "kind": "dues",
        "key": "d1",
        "value": {"who": "Ramesh", "amount": 500, "way": "get", "paid": [{"amount": 200}]},
    }
    ctx = context("अब कितना बाकी है")
    ctx.farm["kept"] = [due]
    assert "Ramesh owes the farmer ₹300 now" in prompt._sums(ctx)
    ctx = context("How old will I be in 2030")
    ctx.user["age"] = 22
    assert f"will be {22 + 2030 - date.today().year} years" in prompt._sums(ctx)
    assert prompt._sums(context("What is the weather today")) == ""


@pytest.mark.parametrize(
    "said",
    [
        "How many reminders do I have tomorrow",
        "How many tasks are left",
        "कितने काम बाकी हैं",
        "किती कामं बाकी आहेत",
        "ఎన్ని పనులు ఉన్నాయి",
    ],
)
def test_counting_the_work_reads_the_list(said):
    [action] = Turn._quick(context(said, page="home", screen="voice"), False).actions
    assert (action["type"], action["what"]) == ("show_list", "tasks")


def test_a_question_writes_nothing_and_its_wrong_words_are_dropped():
    from types import SimpleNamespace

    from app.agent.splitter import ReplySplitter

    split = ReplySplitter()
    split.feed('{"actions":[{"type":"pay_due","who":"Ramesh","amount":200}]}###\nरमेश से अब 100 रुपये बाकी हैं।')
    turn = Turn.__new__(Turn)
    turn.data, turn.misread = SimpleNamespace(form="", shown=""), False
    turn.done_before, turn.did = [], []
    work, _ = turn._start(context("अब कितना बाकी है", page="home", screen="voice"), split, set())
    assert not work and turn.misread


@pytest.mark.parametrize("kind", ["pay_due", "change_last", "add_due", "add_money", "finish_task"])
def test_no_writing_tool_is_run_by_a_question(kind):
    from app.agent.turn import WRITES

    assert kind in WRITES


@pytest.mark.parametrize("said", ["When will you remind me", "What did you remind me about", "कब याद दिलाओगे", "કયારે"])
def test_asking_when_the_reminder_comes_makes_none(said):
    assert not any(action["type"] == "add_task" for action in instant.understand(said) or [])


def test_money_paid_back_in_gujarati_is_left_to_the_model():
    assert instant.understand("રમેશે 100 રૂપિયા પાછા આપ્યા") is None


@pytest.mark.parametrize(
    "said",
    ["How much does Ramesh still owe", "अब रमेश पर कितना बाकी है", "रमेशकडे किती बाकी आहे", "ரமேஷ் எவ்வளவு பாக்கி", "రమేష్ ఎంత బాకీ", "রমেশের কত বাকি", "રમેશ પાસે કેટલા બાકી",
     "ರಮೇಶ್ ಎಷ್ಟು ಬಾಕಿ", "രമേഷ് എത്ര ബാക്കി", "ਰਮੇਸ਼ ਦਾ ਕਿੰਨਾ ਬਾਕੀ ਹੈ", "ରମେଶ କେତେ ବାକି"],
)  # fmt: skip
def test_money_left_is_read_from_the_book(said):
    due = {
        "kind": "dues",
        "key": "d1",
        "value": {"who": "Ramesh", "amount": 500, "way": "get", "paid": [{"amount": 200}]},
    }
    ctx = context(said, page="home", screen="voice")
    ctx.farm["kept"] = [due]
    assert Turn._dues_meant(ctx, [])
    result = asyncio.run(tools.run(ctx, {"type": "show_list", "what": "dues"}))
    assert result.fact == "Still to be paid now: Ramesh owes you ₹300"


def test_money_left_follows_the_talk_and_leaves_other_things_alone():
    ctx = context("How much is left now", page="home", screen="voice")
    ctx.farm["kept"] = [{"kind": "dues", "key": "d1", "value": {"who": "Ramesh", "amount": 500, "way": "get"}}]
    assert Turn._dues_meant(ctx, ["Ramesh gave you ₹200 back"])
    assert not Turn._dues_meant(ctx, ["You sold 5 quintal"])
    ctx.said = "How many tasks are left"
    assert not Turn._dues_meant(ctx, ["Ramesh gave you ₹200 back"])


def test_a_past_spray_is_in_the_diary():
    assert instant.understand("Did I spray anything") == [{"type": "show_list", "what": "diary"}]


@pytest.mark.parametrize(
    "said", ["I sprayed neem oil on onion today", "मैंने आज नीम का छिड़काव किया", "We sprayed the wheat yesterday"]
)
def test_telling_about_a_spray_does_not_open_the_diary(said):
    assert not any(action["type"] == "show_list" for action in instant.understand(said) or [])


@pytest.mark.parametrize(
    ("said", "what"),
    [("How old am I", "age"), ("what is my age", "age"), ("Mitra, how old am I now", "age"), ("what is my name", "name"), ("which village am I from", None), ("where do I live", "village"),
     ("how much land do I have", "land"), ("what is the date", "date"), ("what day is it today", "date"), ("what time is it", "time"),
     ("मेरी उम्र क्या है", "age"), ("मैं कितने साल का हूँ", "age"), ("माझं वय किती आहे", "age"), ("என் வயது என்ன", "age"), ("నా వయసు ఎంత", "age"), ("আমার বয়স কত", "age"),
     ("મારી ઉંમર કેટલી છે", "age"), ("ನನ್ನ ವಯಸ್ಸು ಎಷ್ಟು", "age"), ("എന്റെ വയസ്സ് എത്ര", "age"), ("ਮੇਰੀ ਉਮਰ ਕਿੰਨੀ ਹੈ", "age"), ("ମୋର ବୟସ କେତେ", "age"),
     ("my age is 23", None), ("मेरी उम्र 25 साल है", None), ("My name is Suresh", None), ("मेरा नाम सुरेश है", None), ("How old will I be in 2030", None),
     ("what time should I spray", None), ("what is the date of harvest", None)],
)  # fmt: skip
def test_plain_facts_about_the_farmer_need_no_model(said, what):
    found = Turn._quick(context(said, page="home", screen="voice"), False)
    told = [action["what"] for action in found.actions if action["type"] == "tell"] if found else []
    assert told == ([what] if what else [])


def test_the_age_told_is_the_one_saved():
    ctx = context("How old am I")
    ctx.user["age"] = 22
    assert asyncio.run(tools.run(ctx, {"type": "tell", "what": "age"})).fact == "You are 22 years old"
    ctx.user.pop("age")
    assert "not told me your age" in asyncio.run(tools.run(ctx, {"type": "tell", "what": "age"})).fact

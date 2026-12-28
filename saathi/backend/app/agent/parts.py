"""Tabs and calculators inside pages, found by the name the farmer says in any language."""

import json
import re
from functools import lru_cache
from pathlib import Path

from app.agent.lexicon import compile_words, has, pick

LABELS = {
    "tools": {
        "fertiliser_dose": "tl_fertiliser_dose", "seed": "tl_seed", "spray": "tl_spray", "water_need": "tl_water_need",
        "units": "tl_units", "profit": "tl_profit", "loan_cost": "tl_loan_cost",
    },
    "schemes": {"list": "", "papers": "sc_tabPapers", "applications": "sc_tabClaims", "help": "sc_tabHelp"},
    "money": {"all": "", "dues": "mn_dues", "months": "mn_months", "expense": "", "income": ""},
    "weather": {"work": "wx_tab_work", "week": "wx_tab_week"},
    "doctor": {"cases": "dr_tab_cases", "book": "dr_tab_book"},
    "land": {"water": "ld_water", "soil": "ld_soil"},
    "diary": {"story": "dy_story", "harvest": "entry_harvest", "write": ""},
    "calendar": {"month": "cl_month", "week": "cl_week", "add": ""},
    "exchange": {"near": "ex_near", "mine": "ex_mine"},
    "market": {"price": "", "sell": "", "wait": ""},
}  # fmt: skip
ALSO = {
    "money expense": "add_expense expense_box add_spending खर्च_जोड़ खर्च_डाल खर्च_लिख खर्च_जोड खर्च_टाक খরচ_যোগ செலவு_சேர் செலவை_சேர் ఖర్చు_చేర్ ఖర్చును_చేర్ ಖರ್ಚು_ಸೇರಿಸ ചെലവ്_ചേർ ખર્ચ_ઉમેર ਖਰਚ_ਜੋੜ ଖର୍ଚ୍ଚ_ଯୋଡ",
    "money income": "add_income income_box आमदनी_जोड़ आय_जोड़ कमाई_जोड़ उत्पन्न_जोड আয়_যোগ வருமானம்_சேர் ఆదాయం_చేర్ ಆದಾಯ_ಸೇರಿಸ വരുമാനം_ചേർ આવક_ઉમેર ਆਮਦਨ_ਜੋੜ ଆୟ_ଯୋଡ",
    "money dues": "dues. udhaar उधार_खाता लेणी",
    "schemes papers": "my_papers my_documents scheme_papers कागज काग़ज़ कागद कागज़ কাগজ காகித ஆவண కాగిత ಕಾಗದ ದಾಖಲೆ കടലാസ് രേഖ કાગળ ਕਾਗਜ਼ କାଗଜ",
    "schemes applications": "applied my_applications",
    "weather week": "seven_day 7_day सात_दिन सात_दिवस সাত_দিন ஏழு_நாள் ఏడు_రోజ ಏಳು_ದಿನ ഏഴു_ദിവസ સાત_દિવસ ਸੱਤ_ਦਿਨ ସାତ_ଦିନ",
    "tools seed": "seed बीज बियाण বীজ விதை విత్తన ಬೀಜ വിത്ത് બીજ બિયારણ ਬੀਜ ବିହନ",
    "tools units": "land_unit units. area_converter",
    "tools spray": "spray_tank",
}
NAMES = Path(__file__).parent / "part_names.json"
FILLER = set(["my", "the", "and", "or", "to", "of", "a", "needed", "today", "for", "in"])
LONGEST = 16


@lru_cache
def names() -> list[tuple[str, str, list[str]]]:
    """Every label of every part, cut to stems that survive word endings."""
    rows = []
    for labels in json.loads(NAMES.read_text(encoding="utf-8")).values():
        for place, label in labels.items():
            page, part = place.split()
            words = [word for word in _words(label) if word not in FILLER and len(word) > 1]
            rows.append((page, part, words))
    return rows


@lru_cache
def _also() -> dict[str, re.Pattern[str]]:
    return {place: compile_words(entry) for place, entry in ALSO.items()}


def _words(text: str) -> list[str]:
    return re.findall(r"[\w\u0900-\u0D7F]+", text.casefold())


def _heard(word: str, spoken: list[str]) -> bool:
    if len(word) < 5:
        return word in spoken
    return any(one.startswith(word[: max(4, len(word) * 3 // 4)]) for one in spoken)


def find(said: str, page: str = "") -> tuple[str, str] | None:
    """The one part whose name was spoken. A plain word of another page is left alone, it may mean something else."""
    spoken = _words(said)
    if len(spoken) > LONGEST:
        return None
    score: dict[tuple[str, str], int] = {}
    for place, part, words in names():
        if words and all(_heard(word, spoken) for word in words):
            score[place, part] = max(score.get((place, part), 0), len(words))
    for key, pattern in _also().items():
        if pattern.search(said):
            place, part = key.split()
            score[place, part] = max(score.get((place, part), 0), 2)
    named = [place for place in pick(2, said) if place in LABELS]
    if has("calculator", said):
        named = ["tools"]
    if named:
        score = {key: points for key, points in score.items() if key[0] in named}
    else:
        score = {key: points for key, points in score.items() if key[0] == page or points > 1}
    if not score:
        return None
    best = max(score.values())
    top = [key for key, points in score.items() if points == best]
    here = [key for key in top if key[0] == page]
    top = here or top
    return top[0] if len(top) == 1 else None


def asked(said: str) -> bool:
    """The farmer wants a part opened, not a question answered."""
    return has("unlock", said) or has("part", said) or has("calculator", said) and has("open", said)

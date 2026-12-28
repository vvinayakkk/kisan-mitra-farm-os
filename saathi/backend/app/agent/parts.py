"""Tabs and calculators inside pages, found by the name the farmer says in any language."""

import json
import re
from functools import lru_cache
from pathlib import Path

from app.agent.lexicon import compile_words, has, pick

LABELS = {
    "tools": {
        "fertiliser_dose": "tl_fertiliser_dose", "seed": "tl_seed", "plants": "tl_plants", "spray": "tl_spray",
        "water_need": "tl_water_need", "pump": "tl_pump", "tank": "tl_tank", "drip": "tl_drip", "units": "tl_units",
        "fence": "tl_fence", "labour": "tl_labour", "moisture": "tl_moisture", "bags": "tl_bags",
        "transport": "tl_transport", "storage": "tl_storage", "profit": "tl_profit", "breakeven": "tl_breakeven",
        "loan_cost": "tl_loan_cost", "udhaar": "tl_udhaar", "batai": "tl_batai", "milk": "tl_milk", "solar": "tl_solar",
    },
    "schemes": {"list": "", "papers": "sc_tabPapers", "applications": "sc_tabClaims", "help": "sc_tabHelp"},
    "money": {
        "river": "mn_river", "dues": "mn_dues", "profit": "mn_profit", "budget": "mn_budget", "months": "mn_months",
    },
    "weather": {"work": "wx_tab_work", "week": "wx_tab_week", "water": "wx_tab_water"},
    "doctor": {"cases": "dr_tab_cases", "tank": "dr_tab_tank", "book": "dr_tab_book", "near": "dr_tab_near"},
    "diary": {"story": "dy_story", "harvest": "entry_harvest", "year": "dy_year", "write": ""},
    "calendar": {"season": "cl_season", "month": "cl_month", "week": "cl_week", "day": "day", "add": ""},
    "crops": {"mine": "cr_growing", "compare": "cr_compare", "mix": "cr_mix", "ideas": "cr_ideas"},
    "exchange": {"near": "ex_near", "swaps": "kind_barter", "mine": "ex_mine", "saved": "ex_saved"},
    "market": {"price": "", "sell": "", "wait": "", "compare": ""},
    "health": {"now": "lf_h_now", "years": "lf_h_years"},
    "story": {"film": "lf_s_film", "back": "lf_s_back"},
}  # fmt: skip
ALSO = {
    "money budget": "budget बजट बजेट বাজেট பட்ஜெட் బడ్జెట్ ಬಜೆಟ್ ബജറ്റ് બજેટ ਬਜਟ ବଜେଟ",
    "money dues": "dues. udhaar उधार_खाता लेणी",
    "schemes papers": "my_papers my_documents scheme_papers कागज काग़ज़ कागद कागज़ কাগজ காகித ஆவண కాగిత ಕಾಗದ ದಾಖಲೆ കടലാസ് രേഖ કાગળ ਕਾਗਜ਼ କାଗଜ",
    "schemes applications": "applied my_applications",
    "weather week": "seven_day 7_day सात_दिन सात_दिवस সাত_দিন ஏழு_நாள் ఏడు_రోజ ಏಳು_ದಿನ ഏഴു_ദിവസ સાત_દિવસ ਸੱਤ_ਦਿਨ ସାତ_ଦିନ",
    "weather water": "water. rain_on पानी पाणी জল தண்ணீர் నీరు నీళ్ళు ನೀರು വെള്ളം પાણી ਪਾਣੀ ପାଣି",
    "tools seed": "seed बीज बियाण বীজ விதை విత్తన ಬೀಜ വിത്ത് બીજ બિયારણ ਬੀਜ ବିହନ",
    "tools units": "land_unit units. area_converter",
    "tools breakeven": "break_even breakeven",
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

"""The scheme quiz must follow the eligibility lines in the data, and totals only plain yearly amounts."""

import re

from app.services import forms, schemes


def test_every_eligibility_line_has_its_question() -> None:
    assert set(schemes.ASKS) == set(schemes.BY_ID)
    for scheme in schemes.SCHEMES:
        asks = schemes.ASKS[scheme["id"]]
        assert len(asks) == len(scheme["eligibility"]), scheme["id"]
        for ask in asks:
            names = [name.lstrip("!") for name in re.split(r"[|&]", ask) if name and name != schemes.OFFICE]
            assert set(names) <= set(schemes.QUESTIONS), scheme["id"]


def test_every_question_is_used() -> None:
    used = {name.lstrip("!") for asks in schemes.ASKS.values() for ask in asks for name in re.split(r"[|&]", ask)}
    assert set(schemes.QUESTIONS) == used - {"", schemes.OFFICE}


def test_only_plain_yearly_cash_is_counted() -> None:
    found = {row["id"]: row["cash"] for row in map(lambda s: schemes.check(s, {}), schemes.SCHEMES) if row["cash"]}
    assert found == {
        "pm-kisan": {"amount": 6000, "per": "farm"},
        "nmnf": {"amount": 4000, "per": "acre", "most_acres": 1},
        "mh-namo-shetkari": {"amount": 6000, "per": "farm"},
        "tg-rythu-bharosa": {"amount": 12000, "per": "acre"},
        "ap-annadata-sukhibhava": {"amount": 20000, "per": "farm", "includes": "pm-kisan"},
        "mp-kisan-kalyan": {"amount": 6000, "per": "farm"},
    }


def test_secret_numbers_are_never_kept_in_a_form() -> None:
    for name in forms.FORMS:
        assert not {"aadhaar", "bank"} & set(forms.fill(name, {}, {"aadhaar": "1234", "bank": "5678", "name": "Asha"}))

"""Reads a pesticide, seed or fertiliser label and checks it against the official lists."""

import json
import re
import unicodedata
from datetime import date
from pathlib import Path

from app.core.clock import today
from app.domain import crops
from app.store import Doc

LAW: Doc = json.loads((Path(__file__).parents[2] / "domain" / "pesticides.json").read_text(encoding="utf-8"))
READ = """Read this photo of a farm input label (pesticide, seed or fertiliser) sold in India.
Copy only what is printed.
Return only JSON:
{"label": true or false, "kind": "pesticide|seed|fertiliser|other", "name": "brand name", "maker": "",
"active": ["active ingredient with strength"],
"batch": "", "made": "YYYY-MM or empty", "expiry": "YYYY-MM or empty", "licence": "registration or licence
number", "triangle": "red|yellow|blue|green or empty",
"crops": ["english crop names printed on it"], "dose": number or null, "dose_unit": "ml|g", "dose_per":
"litre|acre|hectare",
"wait_days": number or null, "seen": "one sentence in {language} on how clear the label is"}
Leave a field empty when it cannot be read. Never guess a date or a number."""
TONES = {"red": 4, "yellow": 3, "blue": 2, "green": 1}


BRANDS = {word: name for name, words in LAW["also"].items() for word in words.split()}


def _plain(text: str) -> str:
    return re.sub(r"[^a-z]+", " ", text.casefold().replace("sulph", "sulf")).strip()


def law(names: list[str]) -> list[Doc]:
    """The rule for each banned or limited ingredient. Whole names only: one paraquat salt is banned, another is not."""
    found = []
    text = f" {' | '.join(map(_plain, names))} "
    sold = {
        BRANDS[word]: word
        for name in names
        for word in re.split(r"[^\w\u0900-\u0d7f]+", name.casefold())
        if word in BRANDS
    }

    def called(name: str) -> str:
        """The name to say, with the trade name the farmer used."""
        if f" {_plain(name)} " in text:
            return name
        return f"{sold[name].title()} ({name})" if name in sold else ""

    for name in LAW["banned"]:
        if said := called(name):
            found.append({"name": said, "banned": True, "rule": "Banned in India", "crops": ["*"]})
    return found + [
        {**row, "name": said, "banned": False} for row in LAW["restricted"] if (said := called(row["name"]))
    ]


SOUNDS = {
    **{"KH": "k", "GH": "k", "CH": "s", "JH": "s", "SH": "s", "SS": "s", "TH": "t", "DH": "t", "TT": "t", "DD": "t"},
    **{"PH": "p", "BH": "p", "NN": "n", "NG": "n", "NY": "n", "LL": "l", "RR": "r"},
}
ONE = dict(zip("KGCJTDPBFVWSZNMLRQX", "kkssttppppwssnnlrks", strict=True)) | {"W": "p"}
LATIN = {"ph": "f", "sh": "s", "ch": "s", "ck": "k", "th": "t", "ce": "se", "ci": "si", "cy": "sy", "c": "k"}


def sound(word: str) -> str:
    """The consonants of a word in any Indian script or English, so a name matches however it is written."""
    if word.isascii():
        text = word.casefold()
        for spelt, heard in LATIN.items():
            text = text.replace(spelt, heard)
        made = "".join(ONE.get(letter, "") for letter in text.upper())
    else:
        made = ""
        for letter in word:
            name = unicodedata.name(letter, "")
            if name.endswith(("ANUSVARA", "CANDRABINDU", "BINDI", "TIPPI")):
                made += "n"
            elif " LETTER " in name and (last := name.split()[-1])[0] not in "AEIOU":
                made += next((heard for start, heard in SOUNDS.items() if last.startswith(start)), ONE.get(last[0], ""))
    return re.sub(r"(.)\1+", r"\1", made)


KNOWN = {
    sound(name): name
    for name in [*LAW["banned"], *(row["name"] for row in LAW["restricted"])]
    if " " not in name and len(sound(name)) >= 5
}


def heard(text: str) -> str:
    """A banned or limited pesticide named in what the farmer said, by its trade name or in any script."""
    words = re.findall(r"[\w\u0900-\u0d7f]+", text)
    if sold := next((word for word in words if word.casefold() in BRANDS), ""):
        return sold
    return next((KNOWN[made] for word in words if (made := sound(word)) in KNOWN), "")


def month_end(value: str) -> date | None:
    found = re.fullmatch(r"(\d{4})-(\d{2})(?:-\d{2})?", value or "")
    if not found or not 1 <= int(found[2]) <= 12:
        return None
    year, month = int(found[1]) + (found[2] == "12"), int(found[2]) % 12 + 1
    return date(year, month, 1)


def check(read: Doc, grown: list[str]) -> Doc:
    """Flags for one label. `level` is stop, care or fine."""
    names = [str(name) for name in [*(read.get("active") or []), read.get("name") or ""] if name]
    rules = law(names)
    ends = month_end(str(read.get("expiry") or ""))
    fits = [found for name in read.get("crops") or [] if (found := crops.resolve(str(name)))]
    flags: list[Doc] = []
    for rule in rules:
        here = "*" in rule["crops"] or bool(set(rule["crops"]) & set(grown))
        here = here or bool(rule.get("only") and grown and not set(rule["only"]) & set(grown))
        flags.append(
            {
                "kind": "banned" if rule["banned"] else "limited",
                "level": "stop" if here else "care",
                "name": rule["name"],
                "text": rule["rule"],
            }
        )
    if ends:
        left = (ends - today()).days
        flags.append(
            {
                "kind": "expired" if left <= 0 else "expiring" if left < 60 else "dated",
                "level": "stop" if left <= 0 else "care" if left < 60 else "fine",
                "days": left,
            }
        )
    elif read.get("photo"):
        flags.append({"kind": "no_expiry", "level": "care"})
    if read.get("photo") and read.get("kind") == "pesticide":
        flags += [{"kind": f"no_{key}", "level": "care"} for key in ("batch", "licence") if not read.get(key)]
    if fits and grown:
        good = [crop for crop in grown if crop in fits]
        flags.append(
            {"kind": "crop_ok" if good else "crop_not", "level": "fine" if good else "care", "crops": good or grown[:3]}
        )
    level = (
        "stop"
        if any(f["level"] == "stop" for f in flags)
        else "care"
        if any(f["level"] == "care" for f in flags) or not flags
        else "fine"
    )
    return {
        **read,
        "fits": fits,
        "flags": flags,
        "level": level,
        "danger": TONES.get(str(read.get("triangle") or ""), 0),
        "source": LAW["source"],
        "as_of": LAW["as_of"],
    }

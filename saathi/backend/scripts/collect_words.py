"""Farm content in one file per language. `collect` writes the English list, `publish` writes the files the app reads."""

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
FOLDER = ROOT / "app" / "domain" / "words"
OUT = ROOT.parent / "web" / "public" / "words"
sys.path.insert(0, str(ROOT))


def strings() -> list[str]:
    from app.agent.tools import SAMPLE_WORK
    from app.services import forms, schemes

    domain = ROOT / "app" / "domain"
    crops = json.loads((domain / "crops.json").read_text(encoding="utf-8"))
    diseases = json.loads((domain / "diseases.json").read_text(encoding="utf-8"))
    found: list[str] = []
    for crop in crops:
        found += [crop["soil"], *(s["name"] for s in crop["seasons"])]
        for stage in crop["stages"]:
            found += [stage["name"], *stage["work"]]
    for row in diseases:
        found += [row["name"], *row["symptoms"], row["spread"], *row["now"], *row["treatment"], *row["prevent"]]
    for row in schemes.SCHEMES:
        found += [row["name"], row["benefit"], row["amount"], *row["eligibility"], *row["documents"], *row["steps"]]
    for row in schemes.CONTACTS:
        found += [row["name"], row["hours"], row["for"]]
    for form in forms.FORMS.values():
        found += [form["title"], form["to"], form["declare"], *form["attach"], *(f["label"] for f in form["fields"])]
    found += sorted({crop["category"] for crop in crops})
    found += [row["rule"] for row in json.loads((domain / "pesticides.json").read_text(encoding="utf-8"))["restricted"]]
    found += ["kg", "quintal", "tonne", "bag", "litre", "piece", "hour", "day", "acre", "dozen", "crate"]
    found += ["Water", "Seed", "Fertiliser", "Labour", "Tractor", "Straw", "Milk", "Fodder", "Tractor with driver"]
    found += ["clay", "clay loam", "sandy clay loam", "sandy", "sandy loam", "loam", "Home field", *SAMPLE_WORK]
    found += re.findall(r'"(?:item|want)": "([^"]+)"', (ROOT / "app/services/exchange.py").read_text(encoding="utf-8"))
    return list(dict.fromkeys(text for text in found if text and any(c.isalpha() for c in text)))


def key(text: str) -> str:
    return hashlib.md5(text.encode()).hexdigest()[:7]


if __name__ == "__main__":
    english = {key(text): text for text in strings()}
    FOLDER.mkdir(exist_ok=True)
    if sys.argv[1:] == ["publish"]:
        OUT.mkdir(parents=True, exist_ok=True)
        for path in sorted(FOLDER.glob("??.json")):
            table = json.loads(path.read_text(encoding="utf-8"))
            if path.stem != "en":
                pairs = {english[k]: v for k, v in table.items() if k in english}
                (OUT / path.name).write_text(json.dumps(pairs, ensure_ascii=False), encoding="utf-8")
                print(path.stem, len(pairs), "of", len(english))
    else:
        (FOLDER / "en.json").write_text(json.dumps(english, ensure_ascii=False, indent=0), encoding="utf-8")
        print(len(english), sum(map(len, english.values())))

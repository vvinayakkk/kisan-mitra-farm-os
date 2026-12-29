import json
import re
from pathlib import Path

from app.store import Doc

HERE = Path(__file__).parent.parent / "domain"


def _load(name: str, empty: object) -> object:
    path = HERE / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else empty


SCHEMES: list[Doc] = _load("schemes.json", [])  # type: ignore[assignment]
CONTACTS: list[Doc] = _load("contacts.json", {"helplines": []})["helplines"]  # type: ignore[index]
BY_ID = {scheme["id"]: scheme for scheme in SCHEMES}

QUESTIONS = (
    "owner", "tenant", "tax", "small", "young", "bank", "water", "fruit", "cattle", "fish", "natural", "group", "shg",
    "store", "millet",
)  # fmt: skip
OFFICE = "?"
"""What each eligibility line asks of the farmer, in the order the lines are written. "a|b" is either, "a&b" is both,
"!a" is a no, "" is open to every farmer and OFFICE is something only the office can say."""
ASKS: dict[str, list[str]] = {
    "pm-kisan": ["owner", "!tax"], "pmfby": [OFFICE, ""], "kcc": ["owner|tenant", ""], "pm-kusum": ["", OFFICE],
    "soil-health-card": [""], "pmksy-pdmc": ["water"], "smam": [""], "enam": [OFFICE], "aif": [""],
    "pm-kmy": ["young", "small"], "nfsm-seed": [OFFICE], "midh": ["fruit"], "nmnf": ["natural"], "pkvy": ["natural"],
    "gokul-mission": ["cattle"], "nlm": [""], "pmmsy": ["fish"], "rkvy": [OFFICE], "fpo-10k": ["group"],
    "enwr": ["store"], "pm-aasha": [OFFICE, OFFICE], "namo-drone-didi": ["shg"], "beekeeping": [""],
    "pm-ddky": [OFFICE], "mh-namo-shetkari": ["owner&!tax", "bank"], "tg-rythu-bharosa": ["owner|tenant", ""],
    "ap-annadata-sukhibhava": [OFFICE], "od-cm-kisan": ["small"], "wb-krishak-bandhu": ["owner|tenant"],
    "gj-ikhedut": [OFFICE], "mp-kisan-kalyan": ["owner&!tax"], "ka-raitha-siri": ["millet"],
    "tn-solar-pumpset": ["water"], "hr-meri-fasal": [""],
}  # fmt: skip
"""Limits written in the benefit text that change a yearly total."""
CASH_NOTES: dict[str, Doc] = {"nmnf": {"most_acres": 1}, "ap-annadata-sukhibhava": {"includes": "pm-kisan"}}


def cash(scheme: Doc) -> Doc | None:
    """The yearly cash of a scheme, only when its amount is one plain figure."""
    found = re.fullmatch(r"₹([\d,]+) (per acre )?a year", scheme.get("amount") or "")
    if not found:
        return None
    per = "acre" if found[2] else "farm"
    return {"amount": int(found[1].replace(",", "")), "per": per, **CASH_NOTES.get(scheme["id"], {})}


def check(scheme: Doc, user: Doc) -> Doc:
    """Compare a scheme's simple rules with the profile. Unknown answers are listed, never assumed."""
    rules = scheme.get("rules") or {}
    missing, failed = [], []

    def compare(field: str, fails: object) -> None:
        value = user.get(field)
        if value in (None, "", []):
            missing.append(field)
        elif callable(fails) and fails(value):
            failed.append(field)

    if scheme.get("state"):
        compare("state", lambda state: state != scheme["state"])
    if rules.get("max_acres"):
        compare("land_acres", lambda acres: float(acres) > rules["max_acres"])
    if rules.get("min_age"):
        compare("age", lambda age: int(age) < rules["min_age"])
    if rules.get("max_age"):
        compare("age", lambda age: int(age) > rules["max_age"])
    if rules.get("owner_only"):
        compare("owner", lambda owner: owner is False)
    if rules.get("gender"):
        compare("gender", lambda gender: str(gender).lower() != rules["gender"])
    if rules.get("crops"):
        compare("crops", lambda grown: not set(grown) & set(rules["crops"]))
    status = "no" if failed else "ask" if missing else "yes"
    more = {"asks": ASKS.get(scheme["id"], []), "cash": cash(scheme)}
    return {**scheme, **more, "status": status, "missing": sorted(set(missing)), "failed": failed}


def listing(user: Doc, category: str = "", query: str = "") -> list[Doc]:
    rows = [check(scheme, user) for scheme in SCHEMES]
    rows = [row for row in rows if not (row.get("state") and "state" in row["failed"])]
    if category:
        rows = [row for row in rows if row["category"] == category]
    if query:
        scored = [(score(row, query), row) for row in rows]
        rows = [row for points, row in sorted(scored, key=lambda pair: -pair[0]) if points > 0]
        return rows
    order = {"yes": 0, "ask": 1, "no": 2}
    return sorted(
        rows,
        key=lambda row: (
            row["id"] != "pm-kisan" or row["status"] == "no",
            order[row["status"]],
            row["level"] == "central",
        ),
    )


def named(said: str) -> str:
    """The id of the one scheme a sentence clearly names, or nothing."""
    ranked = sorted(((score(scheme, said), scheme["id"]) for scheme in SCHEMES), reverse=True)
    (best, key), (second, _) = ranked[:2]
    return key if best >= 6 and best > second else ""


def called(said: str) -> str:
    """The id of a scheme said by its own short name, such as KCC or PM Kisan, as whole words."""
    plain = " ".join(re.findall(r"[a-z0-9]+", said.casefold()))
    names = {scheme["id"]: re.sub(r"[-_]", " ", scheme["id"]) for scheme in SCHEMES}
    found = [key for key, name in names.items() if re.search(rf"\b{name.replace(' ', ' ?')}\b", plain)]
    return max(found, key=len, default="")


def score(scheme: Doc, query: str) -> int:
    words = {word for word in re.split(r"[^\w\u0900-\u0D7F]+", query.casefold()) if len(word) > 2}
    title = re.sub(r"[^a-z0-9]", "", f"{scheme['id']}{scheme['name']}".casefold())
    joined = re.sub(r"[^a-z0-9]", "", query.casefold())
    points = 12 if joined and (joined in title or scheme["id"].replace("-", "").replace("_", "") in joined) else 0
    points += sum(4 for word in words if any(word in key or key in word for key in scheme["keywords"] if len(key) > 2))
    points += sum(2 for word in words if word in scheme["name"].casefold())
    points += sum(3 for word in words if word in scheme["category"])
    return points

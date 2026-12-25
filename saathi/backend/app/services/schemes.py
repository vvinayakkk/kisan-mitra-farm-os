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
        compare("gender", lambda gender: gender != rules["gender"])
    if rules.get("crops"):
        compare("crops", lambda grown: not set(grown) & set(rules["crops"]))
    status = "no" if failed else "ask" if missing else "yes"
    return {**scheme, "status": status, "missing": sorted(set(missing)), "failed": failed}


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
    return sorted(rows, key=lambda row: (order[row["status"]], row["level"] == "central"))


def score(scheme: Doc, query: str) -> int:
    words = {word for word in re.split(r"[^\w\u0900-\u0D7F]+", query.casefold()) if len(word) > 2}
    title = re.sub(r"[^a-z0-9]", "", f"{scheme['id']}{scheme['name']}".casefold())
    joined = re.sub(r"[^a-z0-9]", "", query.casefold())
    points = 12 if joined and (joined in title or scheme["id"].replace("-", "").replace("_", "") in joined) else 0
    points += sum(4 for word in words if any(word in key or key in word for key in scheme["keywords"] if len(key) > 2))
    points += sum(2 for word in words if word in scheme["name"].casefold())
    points += sum(3 for word in words if word in scheme["category"])
    return points

"""Copy the names of tabs and calculators from the app's languages, so the voice knows them. Run after changing a label."""

import json
from pathlib import Path

from app.agent.parts import LABELS, NAMES

LOCALES = Path(__file__).parents[2] / "web/src/locales"


def collect() -> dict[str, dict[str, str]]:
    found = {}
    for path in sorted(LOCALES.glob("*.json")):
        words = json.loads(path.read_text(encoding="utf-8"))
        found[path.stem] = {
            f"{page} {part}": words[key] for page, parts in LABELS.items() for part, key in parts.items() if key
        }
    return found


if __name__ == "__main__":
    NAMES.write_text(json.dumps(collect(), ensure_ascii=False, indent=0) + "\n", encoding="utf-8")

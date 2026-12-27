import json
import re
import unicodedata
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from app.store import Doc

HERE = Path(__file__).parent
LETTER = r"\w\u0900-\u0D7F"


def _load(name: str) -> object:
    path = HERE / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


CROPS: list[Doc] = _load("crops.json")  # type: ignore[assignment]
BY_ID: dict[str, Doc] = {crop["id"]: crop for crop in CROPS}
MSP: Doc = _load("msp.json") or {}  # type: ignore[assignment]


ALSO = {
    "chickpea": "gram", "corn": "maize", "makka": "maize", "paddy": "rice", "dhan": "rice", "dhaan": "rice", 
    "arhar": "tur", "ਝੋਨੇ": "rice", "चने": "gram", "गेहु": "wheat", "गव्ह": "wheat", "केले": "banana",
    "बाजरे": "bajra", "മഞ്ഞളിന്": "turmeric",
    "toor": "tur", "pigeon pea": "tur", "peanut": "groundnut", "mungfali": "groundnut", "moongfali": "groundnut",
    "ladyfinger": "okra", "lady finger": "okra", "eggplant": "brinjal", "baingan": "brinjal", "pyaz": "onion", 
    "pyaaz": "onion",
    "kanda": "onion", "pearl millet": "bajra", "sorghum": "jowar", "finger millet": "ragi", "soyabean": "soybean",
    "green gram": "moong", "black gram": "urad", "lentil": "masoor", "gehu": "wheat", "gehun": "wheat", "gahu": "wheat",
    "கடலை": "gram", "गेहू": "wheat", "कनक": "wheat", "प्याज": "onion", "प्याज़": "onion",
}  # fmt: skip


def _even(text: str) -> str:
    """One spelling for words people write with or without the dot and moon marks."""
    return (
        text.casefold().replace("\u0901", "\u0902").replace("\u093c", "").replace("\u0958", "क").replace("\u095b", "ज")
    )


SIGN = "(?=[" + "".join(chr(n) for n in range(0x900, 0xD80) if unicodedata.category(chr(n)) in ("Mn", "Mc")) + "])"

CUT: dict[str, str] = {}


@lru_cache
def _aliases() -> list[tuple[str, str]]:
    pairs: dict[str, str] = {}
    for crop in CROPS:
        words = [crop["id"], crop["name"], *(name for names in crop["names"].values() for name in names)]
        words += [name for name in crop["agmarknet"][:3] if "(" not in name]
        for word in words:
            clean = _even(word).strip()
            if len(clean) > 1:
                pairs.setdefault(clean, crop["id"])
    pairs |= {_even(word): crop for word, crop in ALSO.items()}
    # A name can swap its last vowel sign for a case ending: തെങ്ങ് becomes തെങ്ങിന്.
    for word, crop in list(pairs.items()):
        if len(word) > 4 and unicodedata.category(word[-1]) in ("Mn", "Mc") and word[:-1] not in pairs:
            CUT[word[:-1]] = crop
    pairs |= CUT
    # Tamil drops the last ம் when another word follows: வெங்காயம், வெங்காய விலை.
    pairs |= {word[:-2]: crop for word, crop in pairs.items() if len(word) > 6 and word.endswith("ம்")}
    return sorted(pairs.items(), key=lambda pair: -len(pair[0]))


# Everyday words that only look like a crop: "did", "common", "near", "wire", "yellow", "clear".
NOT_CROPS = re.compile(
    r"(?<!^)केले(?!\s+(?:का|की|के|को|में|पर|से|बेच|लगा|बो|उगा|काट))|आम(?=\s+(?:माप|लागत|तौर|समस्या|जानकारी|खर्च|पैदावार|बात|लोग|आदमी|दाम))|"
    r"मोहरें?|आलेख|धान्य\w*|धान्या|केला(?:य|त)|(?:जतन|अर्ज|नोंद|पूर्ण|बंद|सुरू|खर्च|काम|तयार)\s+केल[ाीे]|केल्या|"
    r"চাল(?:া|ি|ু|ছ)|হলুদ(?=\s+(?:হ|রং|রঙ|দাগ|পাত))|মরিচা|"
    r"(?:ছবি\s+)?তুল(?:ুন|ে|ি|তে|ব\w*|ো)|আদান|ಹತ್ತಿರ|கம்ப[ிங]\w*|(?:மஞ்சள்|పసుపు)(?=\s+(?:நிற|రంగు))|"
    r"അരിക\w*|ഉള്ളില\w*|കമ്പ(?:ി|ോ)\w*|ચોખ્ખ|ହଳଦିଆ|કેરેટ|விடுது"
)


@lru_cache
def _pattern() -> re.Pattern[str]:
    # Very short names such as আম also start common words ("my"), so they must stand alone.
    ends = "(?:ের)?" + rf"(?![{LETTER}])"
    words = "|".join(re.escape(w) + (ends if len(w) < 3 else SIGN if w in CUT else "") for w, _ in _aliases())
    return re.compile(rf"(?<![{LETTER}])(?:{words})(?:e?s)?(?=[^a-z]|$)", re.I)


def mentioned(text: str) -> list[str]:
    """Crop ids spoken in any of the supported languages, in order."""
    if not CROPS:
        return []
    names = dict(_aliases())
    found: list[str] = []
    for match in _pattern().finditer(NOT_CROPS.sub(" ", _even(text))):
        word = match.group(0)
        crop = (
            names.get(word)
            or names.get(word.removesuffix("ের"))
            or names.get(word.removesuffix("s"))
            or names.get(word.removesuffix("es"))
        )
        if crop and crop not in found:
            found.append(crop)
    return found


def resolve(name: str | None) -> str | None:
    text = (name or "").strip().casefold()
    if text in BY_ID:
        return text
    found = mentioned(text)
    return found[0] if found else None


def label(crop: str, language: str = "en-IN") -> str:
    entry = BY_ID.get(crop)
    if not entry:
        return crop
    names = entry["names"].get(language.split("-")[0]) or []
    return names[0] if names else entry["name"]


def care(crop: str) -> str:
    """The checked work of a crop, stage by stage, in one line."""
    return "; ".join(f"{s['name']}, {s['days']} days: {', '.join(s['work'])}" for s in BY_ID[crop]["stages"])


def msp(crop: str) -> Doc | None:
    for season in ("rabi", "kharif"):
        block = MSP.get(season) or {}
        price = (block.get("prices") or {}).get(crop)
        if price:
            before = (block.get("previous") or {}).get("prices", block.get("previous") or {}).get(crop)
            return {"price": price, "season": block["season"], "previous": before, "url": block.get("source_url")}
    return None


def progress(crop: str, sown: date, today: date) -> Doc:
    entry = BY_ID[crop]
    age = max(0, (today - sown).days)
    total = entry["days"]
    stages, start, current = [], 0, 0
    for index, stage in enumerate(entry["stages"]):
        end = start + stage["days"]
        if age >= start:
            current = index
        begins = sown + timedelta(days=start)
        stages.append({**stage, "from": begins.isoformat(), "to": (sown + timedelta(days=end)).isoformat()})
        start = end
    return {
        "age": age,
        "days": total,
        "percent": min(100, round(100 * age / total)),
        "stage": current,
        "stages": stages,
        "harvest": (sown + timedelta(days=total)).isoformat(),
        "kc": crop_coefficient(entry, age),
    }


def crop_coefficient(entry: Doc, age: int) -> float:
    share = min(1.0, age / max(1, entry["days"]))
    start, middle, end = (float(entry["kc"][key]) for key in ("ini", "mid", "end"))
    if share < 0.2:
        return start
    if share < 0.45:
        return round(start + (middle - start) * (share - 0.2) / 0.25, 2)
    if share < 0.78:
        return middle
    return round(middle + (end - middle) * (share - 0.78) / 0.22, 2)

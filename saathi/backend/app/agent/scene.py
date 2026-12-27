"""Pictures for the voice screen: what to draw, and how to talk about one that is already shown."""

import json
import re
from collections import defaultdict, deque
from contextlib import suppress
from typing import Any

from app.agent.tools import Context, Result, tool
from app.store import Doc
from app.voice.languages import resolve

LOOKS = (
    "flow", "branch", "cycle", "road", "steps", "layers", "compare", "bars", "pie", "line", "web", "pyramid", "parts", "place",
)  # fmt: skip
PLACES = (
    "field",
    "paddy",
    "orchard",
    "village",
    "mandi",
    "bank",
    "office",
    "dairy",
    "store",
    "polyhouse",
    "lab",
    "river",
)
SKIES = ("day", "morning", "evening", "night", "rain", "storm", "hot", "cold")
MOST = 7
LOOKED: dict[str, deque[str]] = defaultdict(lambda: deque(maxlen=3))

LOOK_GUIDE = (
    'look: "flow" things done in order, "branch" a choice with yes and no paths, "cycle" what repeats, "road" a plan over days, '
    '"steps" climbing to a goal, "layers" soil, storage or anything stacked, "compare" two or three options, "bars" amounts side by side, '
    '"pie" shares of a whole, "line" change over time, "web" causes or parts around one idea, "pyramid" most to least important, '
    '"parts" one thing with its parts named, "place" a scene with people and things'
)
SHAPE = (
    '{"title": short, "look": one look, "thing": English noun for the main object, "place"?: one of '
    f"{'|'.join(PLACES)}, "
    f'"sky"?: one of {"|".join(SKIES)}, "items": [{{"label": 1-4 words, "note": one short useful fact, "icon": English noun of a real '
    'thing that can be drawn, "value"?: number, "unit"?: text, "to"?: [item numbers it leads to], "when"?: "Day 5" or a month}] 3 to 7}'
)

MORE = re.compile(
    r"explain|in (?:more )?detail|more detail|elaborate|tell me more|more about (?:this|it|that)|go deeper|what (?:is|does|are|do) (?:this|these|that|it)\b|"
    r"why is (?:this|that|it)|how does (?:this|that|it)|(?:first|second|third|next|last) (?:one|part|step|point)|"
    r"विस्तार|डिटेल|समझाओ|समझाइए|समझा दो|समझाएं|और बताओ|और बताइए|इसके बारे|इसका मतलब|यह क्या|ये क्या|ऐसा क्यों|vistar|samjha|detail mein|aur bata|"
    r"सविस्तर|समजाव|अजून सांग|आणखी सांग|हे काय|"
    r"বিস্তারিত|বুঝিয়ে|আরও বল|এটা কী|விரிவா|விளக்க|மேலும் சொல்|இது என்ன|వివర|ఇంకా చెప్ప|ఇది ఏమి|ವಿವರ|ಇನ್ನೂ ಹೇಳ|ಇದು ಏನು|"
    r"വിശദ|കൂടുതൽ പറ|ഇത് എന്ത|વિગત|સમજાવ|વધુ કહ|આ શું|ਵਿਸਥਾਰ|ਸਮਝਾ|ਹੋਰ ਦੱਸ|ਇਹ ਕੀ|ବିସ୍ତାର|ବୁଝା|ଆଉ କୁହ|ଏହା କଣ",
    re.I,
)
TAG = re.compile(r"[\[(【]\s*(\d{1,2})\s*[\])】]")


def parts(raw: str) -> list[str]:
    """The shown card's parts as the phone reads them out, in order."""
    with suppress(ValueError):
        rows = json.loads(raw) if raw else []
        if isinstance(rows, list):
            return [str(row)[:160] for row in rows[:14] if row]
    return []


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    found = re.search(r"-?\d+(?:\.\d+)?", str(value).replace(",", ""))
    return float(found[0]) if found else None


def tidy(raw: Doc, known: set[float] | None = None) -> Doc:
    """A drawing the phone can always show; amounts outside the known facts are left out."""
    items = []
    rows = raw.get("items")
    for row in rows if isinstance(rows, list) else []:
        row = row if isinstance(row, dict) else {"label": row}
        label, note = (str(row.get(key) or "").strip() for key in ("label", "note"))
        if not re.search(r"[^\W\d_]", label):
            first = re.split(r"[.,;:।]", note)[0].strip()
            row = {
                **row,
                "label": " ".join(first.split()[:5]),
                "note": note if len(first.split()) > 5 or first != note else "",
            }
        if not str(row.get("label") or "").strip():
            continue
        item: Doc = {key: str(row.get(key) or "").strip()[:140] for key in ("label", "note", "icon", "unit", "when")}
        item["label"] = item["label"][:120]
        value = _number(row.get("value"))
        if value is not None and (known is None or value in known):
            item["value"] = value
        links = row.get("to") if isinstance(row.get("to"), list) else [row.get("to")]
        item["to"] = [int(n) for n in map(_number, links) if n is not None and 0 < n <= MOST]
        items.append(item)
    items = items[:MOST]
    for item in items:
        item["to"] = [n for n in item["to"] if n <= len(items)]
    valued = sum("value" in item for item in items)
    look = str(raw.get("look") or "")
    if look not in LOOKS or look in ("bars", "pie", "line") and valued < 2:
        look = ""
    place, sky = str(raw.get("place") or ""), str(raw.get("sky") or "")
    return {
        "title": str(raw.get("title") or "")[:90], "items": items, "look": look, "thing": str(raw.get("thing") or "")[:40],
        "place": place if place in PLACES else "", "sky": sky if sky in SKIES else "",
    }  # fmt: skip


@tool(
    "{title, look, thing, place?, sky?, items:[{label, note, icon, value?, unit?, to?, when?}]} draw a living 3D picture of the answer. "
    + LOOK_GUIDE
    + ". Choose the look that fits this question and not the one used last. icon and thing: plain English nouns of real things "
    "(cow, tubewell, sickle, bank, earthworm). value only for real numbers you were given"
)
async def show_visual(
    ctx: Context, title: str, items: list[Any], look: str = "", thing: str = "", place: str = "", sky: str = ""
) -> Result:
    drawn = tidy({"title": title, "items": items, "look": look, "thing": thing, "place": place, "sky": sky}, ctx.known)
    if len(drawn["items"]) < 2:
        raise ValueError("needs at least two items")
    LOOKED[ctx.user["id"]].append(drawn["look"])
    told = "; ".join(f"{item['label']}: {item['note']}" for item in drawn["items"])
    return Result(await ctx.save("visual", drawn), fact=f"{drawn['title']}: {told}")


@tool(
    "{} the farmer asks to explain, or wants more, about the picture already on the voice screen: keeps it and explains it part by part"
)
async def explain_card(ctx: Context) -> Result:
    return Result(fact="explain")


def draw(ctx: Context, answer: str, before: list[str]) -> list[Doc]:
    """Asks for a drawing of an answer that was just spoken."""
    style = resolve(ctx.language).style
    return [
        {
            "role": "system",
            "content": f"Turn the answer below into one drawing for a farmer. Reply with JSON only: {SHAPE}. {LOOK_GUIDE}. "
            f"Looks used just now, take another if it fits: {', '.join(before) or 'none'}. title, label, note, unit and when in "
            f"{style}; look, thing, place, sky and icon in English. Use only facts from the answer; never add a number, price or dose.",
        },
        {"role": "user", "content": f"Question: {ctx.said}\nAnswer: {answer}"},
    ]


def read(text: str, known: set[float]) -> Doc | None:
    found = re.search(r"\{.*\}", text, re.S)
    with suppress(ValueError):
        row = json.loads(found[0]) if found else None
        if isinstance(row, dict):
            drawn = tidy(row, known)
            return drawn if len(drawn["items"]) > 1 else None
    return None


def explain(ctx: Context, shown: list[str], facts: str, talk: list[Doc]) -> list[Doc]:
    """Asks for a spoken walk through the card on the screen; every sentence names the part it is about."""
    listed = "\n".join(f"[{n}] {part}" for n, part in enumerate(shown, 1))
    style = resolve(ctx.language).style
    earlier = [{"role": row["role"], "content": row["text"][:300]} for row in talk[-4:]]
    return [
        {
            "role": "system",
            "content": f"You are Mitra, a farm assistant. Speak only {style}. A picture is on the farmer's screen; its parts are listed. "
            "The farmer wants it explained. The picture stays; you point at its parts while you talk. Write 3 to 7 short spoken "
            "sentences, each on its own line and starting with the number of the part it is about in square brackets, like [2]. "
            "If the farmer asks about one part, stay on that part. Say what it means, why it matters and what to do, things the picture "
            "does not already say; do not read the picture out. No lists, markdown or emoji. Never invent a price, amount, date or "
            "medicine dose; for a dose say to follow the label and ask the KVK."
            f"\n\nParts on the screen:\n{listed}\n\nFarm facts:\n{facts[:2500]}",
        },
        *earlier,
        {"role": "user", "content": ctx.said},
    ]


def lead(said: str, language: str, before: list[str]) -> list[Doc]:
    """Asks for the few words a person says while starting on a request."""
    return [
        {
            "role": "system",
            "content": f"A farmer just asked a helper something. Write only the 3 to 8 words the helper murmurs while turning to it, in {resolve(language).style}. "
            "It says in the first person that the helper is now looking at, thinking about or going through the subject the farmer named, such as 'Looking into yellow rust in wheat' or 'Thinking about your onion price'. Use only facts the farmer said; add nothing new about the crop, weather or price. "
            "It is never the answer: no advice, medicine, fertiliser, number, cause, result, plan or promise, nothing you will bring, give or do in the field, and no question. "
            "Never call the farmer brother, sister, sir, madam or friend. Never say one second, one minute, wait, hold on, a moment, let me check or "
            f"okay, in any language. Do not begin like any of these: {' / '.join(before) or 'none'}.",
        },
        {"role": "user", "content": said[:300]},
    ]

"""Buttons and fields of the open page, worked by voice. The phone lists them; the reply says which to use."""

import json
import re
from contextlib import suppress
from typing import Annotated, Any, Literal

from pydantic import Field

from app.agent import instant, trail
from app.agent.lexicon import has
from app.agent.tools import Context, Result, tool
from app.store import Doc

LIMIT = 110
KINDS = {"button", "link", "field", "number", "date", "choice", "check"}
MORE_WORDS = 4


def read(raw: str) -> list[Doc]:
    """The phone's list of controls, cleaned; anything odd is dropped."""
    rows: object = []
    with suppress(ValueError):
        rows = json.loads(raw) if raw else []
    kept = []
    for row in rows if isinstance(rows, list) else []:
        if not (isinstance(row, dict) and isinstance(row.get("id"), int) and row.get("kind") in KINDS):
            continue
        text = {key: str(row.get(key) or "")[:80] for key in ("label", "value", "near", "en")}
        options = [str(option)[:40] for option in (row.get("options") or [])[:30]]
        kept.append({"id": row["id"], "kind": row["kind"], **text, "options": options,
                     "day": row["day"] if re.fullmatch(r"\d{4}-\d\d-\d\d", str(row.get("day"))) else "",
                     "on": bool(row.get("on")), "danger": bool(row.get("danger")), "off": bool(row.get("off")), "over": bool(row.get("over"))})  # fmt: skip
    return kept[:LIMIT]


def opened(raw: str) -> Doc:
    """What is open inside the page: the box on top with what it holds, and the tab, day or row chosen."""
    found: object = None
    with suppress(ValueError):
        found = json.loads(raw) if raw else None
    if not isinstance(found, dict):
        return {}

    def words(value: object, most: int = 60) -> str:
        return re.sub(r"\s+", " ", str(value or "")).strip()[:most]

    fields = [
        [words(row[0], 40), words(row[1])]
        for row in (found.get("fields") or [])[:8]
        if isinstance(row, list) and len(row) == 2 and words(row[1])
    ]
    kept = {"box": words(found.get("box")), "fields": fields}
    kept |= {key: [words(one) for one in (found.get(key) or [])[:6] if words(one)] for key in ("picked", "chosen")}
    return {key: value for key, value in kept.items() if value}


def inside(open_now: Doc) -> str:
    """The same in words, for the model."""
    parts = []
    if "box" in open_now or "fields" in open_now:
        held = [f"{label}: {value}" for label, value in open_now.get("fields", [])] + open_now.get("picked", [])
        name = open_now.get("box") or "without a title"
        parts.append(f'The box "{name}" is open on top of the page{f", holding {', '.join(held)}" if held else ""}')
    if open_now.get("chosen"):
        parts.append(f"Chosen on the page: {', '.join(open_now['chosen'])}")
    return ". ".join(parts)


def describe(controls: list[Doc]) -> str:
    def one(row: Doc) -> str:
        extra = [f"= {row['en']}" if row.get("en") else "", f"day {row['day']}" if row.get("day") else "", f"now {row['value']}" if row["value"] else "", "chosen" if row["on"] else "", "ready once the fields before it are filled" if row["off"] else "",
                 f"in: {row['near']}" if row["near"] else "", f"options: {', '.join(row['options'])}" if row["options"] else ""]  # fmt: skip
        return f'{row["id"]} {row["kind"]} "{row["label"]}"' + "".join(f" ({part})" for part in extra if part)

    return "; ".join(map(one, controls))


def steps_done(before: str) -> str:
    """The finished steps in words, without control numbers, misses or repeats."""
    steps = [re.sub(r" \(\d+\)$", "", step.strip()) for step in before.split(";")]
    return "; ".join(dict.fromkeys(step for step in steps if step and not step.startswith("control ")))


def unset(ctx: Context) -> str:
    """Figures the farmer said that no field on the page holds yet."""
    held = {number for row in ctx.controls for number in _figures(row["value"])} | _figures(ctx.before)
    left = sorted(_figures(ctx.said) - held)
    if not left or not any(row["kind"] in ("number", "field") for row in ctx.controls):
        return ""
    return f"No field holds {', '.join(f'{one:g}' for one in left)} yet: set it now in the field it belongs to with use_screen, before any answer. "


def _figures(text: str) -> set[float]:
    return {value for value, *_ in instant.numbers(instant.clean(text))}


def _words(text: str) -> list[str]:
    return re.findall(r"[\w\u0900-\u0D7F]+", text.casefold())


def direct(said: str, controls: list[Doc]) -> Doc | None:
    """A plain "press <label>" needs no model: one control whose whole label was spoken."""
    if not has("press", said):
        return None
    spoken = _words(said)
    found = []
    for row in controls:
        label = _words(row["label"])
        if row["kind"] in ("button", "link") and label and f" {' '.join(label)} " in f" {' '.join(spoken)} ":
            found.append((len(label), row))
    if not found:
        found = [
            (len(label), row)
            for row in controls
            if row["kind"] in ("button", "link")
            and len(label := _words(row["label"])) > 1
            and set(label) <= set(spoken)
        ]
    if not found:
        return None
    size = max(length for length, _ in found)
    best = [row for length, row in found if length == size]
    if len({row["near"] for row in best}) != 1 or len(spoken) - size > MORE_WORDS:
        return None
    return {"type": "use_screen", "steps": [{"id": best[0]["id"]}]}


def unlocked(said: str, controls: list[Doc]) -> Doc | None:
    """ "Open the add expense box": the one safe button whose whole name of two words or more was spoken."""
    spoken = set(_words(said))
    if not has("open", said) or has("ask", said):
        return None
    rows = [
        row for row in controls
        if row["kind"] in ("button", "link") and not row["danger"] and not row["off"] and not row["over"]
        and len(name := set(_words(row["label"]))) > 1 and name <= spoken and len(spoken - name) <= MORE_WORDS
    ]  # fmt: skip
    return {"type": "use_screen", "steps": [{"id": rows[0]["id"]}]} if len(rows) == 1 else None


def filled(said: str, controls: list[Doc]) -> Doc | None:
    """ "Set land in acres to 6": one figure, and one number field whose whole name was spoken."""
    spoken, figures = _words(said), _figures(said)
    if len(figures) != 1 or has("ask", said):
        return None
    rows = [
        row for row in controls
        if row["kind"] in ("number", "field") and not row["off"]
        and any(len(name := _words(row.get(key) or "")) > 1 and set(name) <= set(spoken) for key in ("label", "en"))
    ]  # fmt: skip
    if len({row["label"] for row in rows}) != 1 or len(spoken) - len(_words(rows[0]["label"])) > MORE_WORDS + 3:
        return None
    return {"type": "use_screen", "steps": [{"id": rows[0]["id"], "value": f"{figures.pop():g}"}]}


def named(said: str, controls: list[Doc]) -> Doc | None:
    """The whole sentence is the label of one safe button on the page."""
    spoken = _words(said)
    rows = [row for row in controls if row["kind"] in ("button", "link") and _words(row["label"]) == spoken]
    if len(spoken) < 2 or len(rows) != 1 or rows[0]["danger"] or rows[0]["off"]:
        return None
    return {"type": "use_screen", "steps": [{"id": rows[0]["id"]}]}


NOT_TASKS = {"Not sure", "Previous month", "Next month"}


def offers(controls: list[Doc], most: int = 6) -> list[str]:
    """What the open page can do, from its own buttons: plain words, each once."""
    labels = [
        row["label"]
        for row in controls
        if row["kind"] in ("button", "link") and not row["over"] and not row["off"] and not row["danger"]
        and 1 < len(row["label"].split()) < 7 and not re.search(r"[\d?]", row["label"]) and (row.get("en") or row["label"]) not in NOT_TASKS
    ]  # fmt: skip
    return list(dict.fromkeys(labels))[:most]


@tool("{} go back: closes the open box, or returns to the page before")
async def go_back(ctx: Context) -> Result:
    pages = trail.been(ctx.trail, " ".join(filter(None, (ctx.page or ctx.screen, ctx.crop))))
    return Result(
        ui={"type": "back"}, fact=f"Went back{f'; the page before was {trail.name(pages[0])}' if pages else ''}"
    )


@tool('{to?: "down"|"up"|"top"|"bottom"} move the open page to see more of it')
async def scroll(ctx: Context, to: str = "down") -> Result:
    return Result(ui={"type": "scroll", "to": to if to in ("up", "top", "bottom") else "down"}, fact="The page moved")


ASKED = Literal["place", "way", "press", "can"]


@tool(
    '{about: "place"|"way"|"press"|"can"} place = where am I; way = which pages did I open; press = what was pressed or just done; can = what can be done here'
)
async def where_am_i(ctx: Context, about: ASKED = "place") -> Result:
    place = ctx.page if ctx.screen in ("chat", "voice", "call") and ctx.page else ctx.screen
    now = " ".join(filter(None, (place, ctx.crop)))
    been = trail.been(ctx.trail, now)
    pages = [trail.name(page, ctx.language) for page in been]
    parts = [part for part in ctx.seen.split("On the voice screen:")[0].split(" | ") if not part.startswith("Message")]
    items = [part for part in parts if 2 < len(part) < 60 and re.search(r"[^\W\d_]{3}", part)][1:6]
    can = offers(ctx.controls)
    if ctx.screen == "call" and about in ("place", "can"):
        return Result(fact=f"The farmer is on a live camera call with Mitra. Mitra can say {trail.ASKS['call']}")
    card = await ctx.save(
        "here",
        {
            "about": about,
            "screen": place,
            "crop": ctx.crop,
            "items": items,
            "can": can[:4],
            "been": been,
            "inside": ctx.inside,
        },
    )
    here = f"The farmer is on this page now: {trail.name(now, ctx.language)}"
    use = f"This page is for: {trail.PURPOSE.get(place, '')}"
    came = f"The farmer came here from: {pages[0]}" if pages else "This is the first page opened in this visit"
    facts = {
        "place": [here, inside(ctx.inside), use],
        "way": [here, f"Before it, latest first: {', then '.join(pages)}" if pages else came],
        "press": [f"Last press: {trail.last_press(ctx.trail, ctx.language) or 'nothing was pressed in this visit'}",
                  f"Before that: {trail.describe(ctx.trail[-6:], ctx.language)}", here],
        "can": [here, use, f"The farmer can ask Mitra here for: {trail.ASKS.get(place, '')}. Name two or three of these as things to ask for"],
    }  # fmt: skip
    return Result(card, fact=". ".join(filter(None, facts[about])))


def _right_day(ctx: Context, row: Doc) -> Doc:
    """A button of another day than the one asked for is never pressed: the same button of the right day is."""
    asked = instant.named_day(ctx.said) if row.get("day") and not has("move", ctx.said) else None
    if not asked or row["day"] == asked.isoformat():
        return row
    same = [one for one in ctx.controls if one.get("day") == asked.isoformat()]
    if not same:
        raise LookupError(f"that button is for {row['day']}; first open_screen calendar with day {asked.isoformat()}")
    plain = [re.sub(r"\d+", "", one["label"]).split()[:1] for one in (row, *same)]
    return next((one for one, words in zip(same, plain[1:], strict=True) if words == plain[0]), same[0])


@tool(
    "{steps: [{id, value?}], more?: bool} press buttons and fill fields listed under Controls, in order; more true when a further step is needed after the page changes"
)
async def use_screen(
    ctx: Context, steps: Annotated[list[dict[str, Any]], Field(min_length=1, max_length=20)], more: bool = False
) -> Result:
    by_id = {row["id"]: row for row in ctx.controls}
    by_label = {row[key].casefold(): row for key in ("en", "label") for row in reversed(ctx.controls) if row.get(key)}
    clean, told = [], []
    for step in steps:
        row = (
            by_id.get(int(step["id"]))
            if str(step.get("id", "")).isdigit()
            else by_label.get(str(step.get("label") or step.get("id")).casefold())
        )
        if not row:
            continue
        row = _right_day(ctx, row)
        if row["danger"] and ctx.step:
            raise LookupError(f"'{row['label']}' cannot be undone, so it waits until the farmer says to press it")
        if row["danger"] and not (has("remove", ctx.said) or set(_words(row["label"])) & set(_words(ctx.said))):
            raise LookupError(f"'{row['label']}' was not asked for")
        value = step.get("value")
        fills = row["kind"] not in ("button", "link") and value is not None
        finished = (
            row["value"].casefold() == str(value).casefold()
            if fills
            else f"pressed {row['label']} ({row['id']})" in ctx.before
        )
        if finished:
            continue
        clean.append({"id": row["id"], "value": str(value)[:300]} if fills else {"id": row["id"]})
        told.append(f"set {row['label']} to {value}" if fills else f"pressed {row['label']}")
    filled = re.findall(r"set (.+?) to ", ctx.before)
    form_done = bool(filled) and not any(label.casefold() in by_label for label in filled)
    if ctx.step and (not clean or form_done and not any("value" in step for step in clean)):
        return Result(fact=f"Finished on the page: {steps_done(ctx.before)}")
    if not clean:
        raise LookupError("that button is not on this page")
    only_press = len(clean) == 1 and "value" not in clean[0] and len(_words(ctx.said)) <= 7 and not more
    looks_again = not only_press and direct(ctx.said, ctx.controls) is None
    name = told[0].removeprefix("pressed ") if only_press else ""
    return Result(
        ui={"type": "act", "steps": clean, "more": looks_again, "name": name},
        fact="Just now on the page: " + ", ".join(told),
    )

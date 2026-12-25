"""Buttons and fields of the open page, worked by voice. The phone lists them; the reply says which to use."""

import json
import re
from contextlib import suppress
from typing import Annotated, Any

from pydantic import Field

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
        text = {key: str(row.get(key) or "")[:80] for key in ("label", "value", "near")}
        options = [str(option)[:40] for option in (row.get("options") or [])[:30]]
        kept.append({"id": row["id"], "kind": row["kind"], **text, "options": options,
                     "on": bool(row.get("on")), "danger": bool(row.get("danger")), "off": bool(row.get("off"))})  # fmt: skip
    return kept[:LIMIT]


def describe(controls: list[Doc]) -> str:
    def one(row: Doc) -> str:
        extra = [f"now {row['value']}" if row["value"] else "", "chosen" if row["on"] else "", "ready once the fields before it are filled" if row["off"] else "",
                 f"in: {row['near']}" if row["near"] else "", f"options: {', '.join(row['options'])}" if row["options"] else ""]  # fmt: skip
        return f'{row["id"]} {row["kind"]} "{row["label"]}"' + "".join(f" ({part})" for part in extra if part)

    return "; ".join(map(one, controls))


def steps_done(before: str) -> str:
    """The finished steps in words, without control numbers, misses or repeats."""
    steps = [re.sub(r" \(\d+\)$", "", step.strip()) for step in before.split(";")]
    return "; ".join(dict.fromkeys(step for step in steps if step and not step.startswith("control ")))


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


@tool(
    "{steps: [{id, value?}], more?: bool} press buttons and fill fields listed under Controls, in order: value fills a field or picks an "
    "option, no value presses. more true when the request needs a further step after the page changes"
)
async def use_screen(
    ctx: Context, steps: Annotated[list[dict[str, Any]], Field(min_length=1, max_length=20)], more: bool = False
) -> Result:
    by_id = {row["id"]: row for row in ctx.controls}
    by_label = {row["label"].casefold(): row for row in reversed(ctx.controls)}
    clean, told = [], []
    for step in steps:
        row = (
            by_id.get(int(step["id"]))
            if str(step.get("id", "")).isdigit()
            else by_label.get(str(step.get("label") or step.get("id")).casefold())
        )
        if not row:
            continue
        if row["danger"] and ctx.step:
            raise LookupError(f"'{row['label']}' cannot be undone, so it waits until the farmer says to press it")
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
    return Result(
        ui={"type": "act", "steps": clean, "more": looks_again}, fact="Just now on the page: " + ", ".join(told)
    )

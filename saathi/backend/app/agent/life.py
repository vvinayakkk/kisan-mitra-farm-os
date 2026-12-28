"""Voice tools for the newer pages. Each says its answer from facts, in the farmer's language, through `say` lines on its card."""

import asyncio
import math
import re
from datetime import datetime, timedelta
from typing import Annotated, Literal

from pydantic import Field

from app.agent import heard, instant, parts
from app.agent.lexicon import has
from app.agent.manage import pick
from app.agent.spoken import _date as date_word
from app.agent.spoken import farm_words, mandi, money, say
from app.agent.tools import AnyCrop, Context, Crop, Day, MaybeNumber, Money, Result, _drop, tool
from app.core.clock import now
from app.core.ids import new_id
from app.domain import crops
from app.services import farm, weather
from app.services.life import (
    around,
    bills,
    keepsake,
    labels,
    losses,
    satellite,
    trucks,
)
from app.store import Doc

CAUSE = Literal[
    "hail", "flood", "cloudburst", "landslide", "lightning_fire", "animals", "cut_rain", "cut_storm", "drought", "pest", "other",
]  # fmt: skip


def _tell(ctx: Context, key: str, **values: object) -> str:
    return say(ctx.language, key, **values)


async def _kept(ctx: Context, kind: str, key: str, value: Doc | None) -> Doc:
    """Keep one thing for a page and return the step that takes it back."""
    store, doc_id = ctx.c.store, keepsake.kept_id(ctx.user, kind, key)
    before = await store.get("kept", doc_id)
    if value is None:
        await store.delete("kept", doc_id)
    else:
        await keepsake.put(store, ctx.user, kind, key, value)
    return {"collection": "kept", "id": doc_id, **({"before": before} if before else {})}


async def _card(ctx: Context, kind: str, data: Doc, lines: list[str], undo: list[Doc] | None = None) -> Result:
    card = await ctx.save(kind, {**data, "say": lines}, undo=undo)
    return Result(card, fact=" ".join(lines), lookup=not undo)


def _crop(ctx: Context, crop: str | None) -> str:
    found = crop or ctx.crop or ctx.main_crop
    if not found:
        raise LookupError("no crop is known yet; ask which crop")
    return found


# ---- crop loss, bills and labels


def loss_view(ctx: Context, row: Doc) -> Doc:
    quote = next(iter(ctx.c.market.quotes(row["crop"], near=ctx.here, limit=1)), None)
    return losses.view(row, quote["modal"] if quote else None)


@tool(
    '{crop?, cause: "hail"|"flood"|"cloudburst"|"landslide"|"lightning_fire"|"animals"|"cut_rain"|"cut_storm" (cut = harvested, drying in the field)|"drought"|"pest"|"other", share?: percent lost, acres?, hours_ago?} a crop was DESTROYED: start the insurance report'
)
async def report_loss(
    ctx: Context,
    cause: CAUSE,
    crop: AnyCrop = None,
    share: Annotated[float, Field(ge=1, le=100)] = 50,
    acres: MaybeNumber = None,
    hours_ago: Annotated[float, Field(ge=0, le=720)] = 1,
) -> Result:
    chosen = _crop(ctx, crop)
    if cause not in losses.CAUSES:
        return await _card(
            ctx,
            "contact",
            {"rows": [{"name": "Crop insurance", "number": "14447", "for": ""}]},
            [_tell(ctx, "ls_other")],
        )
    grown = next((row for row in ctx.farm["crops"] if row["crop"] == chosen), {})
    value = {
        "crop": chosen,
        "cause": cause,
        "at": (now() - timedelta(hours=hours_ago)).isoformat(timespec="minutes"),
        "share": round(share),
        "acres": acres or grown.get("acres") or ctx.user.get("land_acres") or 1,
        "photos": {},
        "status": "open",
        "note": "",
    }
    key = new_id("los")[-8:].replace("-", "x")
    step = await _kept(ctx, "claims", key, value)
    view = loss_view(ctx, {**value, "key": key})
    name = crops.label(chosen, ctx.language)
    first = (
        _tell(ctx, "ls_saved", crop=name, hours=max(0, int(view["left"])))
        if view["left"] > 0
        else _tell(ctx, "ls_late", crop=name)
    )
    what = _tell(ctx, "ls_share", share=round(share))
    return await _card(ctx, "loss", view, [first, what, _tell(ctx, "ls_photo")], [step])


@tool("{number?} the farmer has told the insurance company")
async def claim_reported(ctx: Context, number: Annotated[str, Field(max_length=30)] = "") -> Result:
    rows = await keepsake.every(ctx.c.store, ctx.user, "claims")
    row = next((row for row in rows if row["status"] == "open"), next(iter(rows), None))
    if not row:
        raise LookupError(_tell(ctx, "ls_none"))
    spoken_number = re.search(r"[A-Z]{0,6}[-/]?\d[\dA-Z/-]{2,}", ctx.said.upper())
    docket = (spoken_number[0] if spoken_number else number).strip()
    value = {key: val for key, val in row.items() if key not in ("key", "kept_at", "at_kept")}
    value |= {"status": "sent", **({"docket": docket} if docket else {})}
    step = await _kept(ctx, "claims", row["key"], value)
    name = crops.label(row["crop"], ctx.language)
    line = _tell(ctx, "ls_told", crop=name, number=" ".join(docket)) if docket else _tell(ctx, "ls_done", crop=name)
    return await _card(ctx, "loss", loss_view(ctx, {**value, "key": row["key"]}), [line], [step])


@tool("{} the crop loss reports and the hours left", lookup=True)
async def show_losses(ctx: Context) -> Result:
    rows = await keepsake.every(ctx.c.store, ctx.user, "claims")
    if not rows:
        return Result(fact=_tell(ctx, "ls_none"), ui={"type": "open", "screen": "claim"}, lookup=True)
    view = loss_view(ctx, rows[0])
    name = crops.label(view["crop"], ctx.language)
    key = "ls_done" if view["status"] == "sent" else "ls_saved" if view["left"] > 0 else "ls_late"
    return await _card(ctx, "loss", view, [_tell(ctx, key, crop=name, hours=max(0, int(view["left"])))])


def slip(said: str, action: Doc) -> Doc:
    """A sale told on the bill page is a slip to check, with every figure in the place the farmer gave it."""
    if whole := heard.slip(said):
        return whole
    told = [value for value, *_ in instant.numbers(instant.clean(said))]
    crop = (crops.mentioned(said) or [crops.resolve(str(action.get("crop") or ""))])[0]
    if not crop or len(told) < 2:
        return action
    quantity, rate = sorted(told[:2])
    paid = next((value for value in told[2:] if 0.5 <= value / (quantity * rate or 1) <= 1.05), None)
    return {"type": "check_bill", "crop": crop, "quantity": quantity, "rate": rate, **({"paid": paid} if paid else {})}


def bill_lines(ctx: Context, bill: Doc) -> list[str]:
    flags = {row["kind"]: row for row in bill["flags"]}
    key, amount = (
        ("bl_sum", flags["sum"]["amount"])
        if "sum" in flags
        else ("bl_due", bill["due"])
        if "unpaid" in flags
        else ("bl_fine", 0)
    )
    lines = [_tell(ctx, key, amount=money(amount))]
    if "cuts" in flags:
        lines.append(_tell(ctx, "bl_cuts", amount=money(flags["cuts"]["amount"]), share=f"{flags['cuts']['share']:g}"))
    if "rate" in flags:
        low = flags["rate"]["level"] == "care"
        lines.append(
            _tell(ctx, "bl_rate_low", amount=money(abs(flags["rate"]["amount"]))) if low else _tell(ctx, "bl_rate_ok")
        )
    return lines


@tool(
    "{crop, quantity: quintals, rate: per quintal, paid?, commission?, loading?, weighing?, other_cuts?, mandi?, day?} check a mandi sale bill; not a new sale"
)
async def check_bill(
    ctx: Context,
    crop: Crop,
    quantity: Money,
    rate: Money,
    paid: MaybeNumber = None,
    commission: MaybeNumber = None,
    loading: MaybeNumber = None,
    weighing: MaybeNumber = None,
    other_cuts: MaybeNumber = None,
    mandi: str = "",
    day: Day | None = None,
) -> Result:
    cuts = [("commission", commission), ("loading", loading), ("weighing", weighing), ("other", other_cuts)]
    raw = {
        "crop": crop,
        "quantity": quantity,
        "rate": rate,
        "paid": paid,
        "mandi": mandi,
        "day": day.isoformat() if day else "",
        "cuts": [{"name": name, "amount": amount} for name, amount in cuts if amount],
    }
    bill = bills.check(ctx.c.market, raw, ctx.here, ctx.user.get("state") or "")
    key, lines = new_id("bil")[-8:].replace("-", "x"), bill_lines(ctx, bill)
    step = await _kept(ctx, "bills", key, {**bill, "say": lines})
    return await _card(ctx, "bill", {**bill, "key": key}, lines, [step])


def label_lines(ctx: Context, found: Doc) -> list[str]:
    lines = []
    for flag in found["flags"]:
        if flag["kind"] in ("banned", "limited"):
            kind = "never" if flag["kind"] == "limited" and flag["level"] == "stop" else flag["kind"]
            lines.append(
                _tell(ctx, f"lb_{kind}", name=flag["name"], rule=farm_words(ctx.language, flag["text"]).rstrip(".। "))
            )
        elif flag["kind"] in ("expired", "expiring", "crop_not"):
            lines.append(_tell(ctx, f"lb_{flag['kind']}", days=flag.get("days")))
    return lines[:3] or [_tell(ctx, "lb_fine" if found.get("photo") else "lb_unknown", name=found.get("name"))]


@tool(
    "{name: pesticide or active ingredient, crop?} is it banned, limited or allowed",
    lookup=True,
)
async def check_label(
    ctx: Context, name: Annotated[str, Field(min_length=3, max_length=60)], crop: AnyCrop = None
) -> Result:
    grown = (
        [crop]
        if crop
        else list(dict.fromkeys([row["crop"] for row in ctx.farm["crops"]] + (ctx.user.get("crops") or [])))
    )
    if named := crops.resolve(name):
        scanned = await keepsake.every(ctx.c.store, ctx.user, "labels")
        if not scanned:
            raise LookupError(f"{name} is a crop; ask for the pesticide's name or open the packet scanner")
        last = scanned[0]
        found = labels.check({**last, "kind": last.get("kind") or "pesticide"}, [named])
    else:
        found = labels.check({"name": name, "active": [name], "kind": "pesticide"}, grown)
    if not found["flags"]:
        # Not on the list is not the same as safe: a typed name may be misspelt or unknown.
        found["level"] = "unknown"
    return await _card(ctx, "label", found, label_lines(ctx, found))


PUMP, WATER = 15, 200


def mix_of(dose: float, per: str, acres: float) -> Doc:
    """What a printed dose comes to on this much land; the label page does the same sum."""
    water = WATER * acres
    total = dose * water if per == "litre" else dose * acres / (2.47 if per == "hectare" else 1)
    pumps = max(1, math.ceil(water / PUMP))
    return {"total": round(total), "pumps": pumps, "each": round(total / pumps, 1)}


@tool(
    "{acres?} how much of the last scanned medicine to mix",
    lookup=True,
)
async def mix_dose(ctx: Context, acres: MaybeNumber = None) -> Result:
    rows = await keepsake.every(ctx.c.store, ctx.user, "labels")
    last = next((row for row in rows if row.get("dose")), None)
    if not last or not last.get("dose_per"):
        return Result(ui={"type": "open", "screen": "label"}, fact=_tell(ctx, "mx_none"), lookup=True)
    if last["level"] == "stop":
        return await _card(ctx, "label", last, label_lines(ctx, last))
    land = heard._acres(instant.clean(ctx.said)) or acres or (ctx.farm["crops"] or [{}])[0].get("acres") or 1
    mix, unit = mix_of(float(last["dose"]), last["dose_per"], float(land)), last.get("dose_unit") or "ml"
    line = _tell(
        ctx,
        "mx_line",
        name=last["name"],
        acres=f"{land:g}",
        total=f"{mix['total']} {unit}",
        each=f"{mix['each']:g} {unit}",
        pumps=mix["pumps"],
    )
    return await _card(ctx, "label", {**last, "mix": {**mix, "acres": land}}, [line])


# ---- the practice trader


SKY = re.compile(r"satellite|सैटेलाइट|सेटेलाइट|उपग्रह|উপগ্রহ|স্যাটেলাইট|செயற்கைக்கோள்|சாட்டிலைட்|ఉపగ్రహ|శాటిలైట్|ಉಪಗ್ರಹ|ಸ್ಯಾಟಲೈಟ್|ഉപഗ്രഹ|സാറ്റലൈറ്റ്|ઉપગ્રહ|સેટેલાઇટ|ਸੈਟੇਲਾਈਟ|ଉପଗ୍ରହ|ସାଟେଲାଇଟ", re.I)  # fmt: skip
CLOSE = re.compile(r"\bnear(?:by| me| us| my)?\b|around (?:me|us|here)|close to (?:me|us|my)|neighbou?r|आस.?पास|आसपास|पड़ोस|जवळपास|जवळ|আশেপাশে|কাছে|அருகில்|பக்கத்தில்|దగ్గర|చుట్టుపక్కల|ಹತ್ತಿರ|ಅಕ್ಕಪಕ್ಕ|അടുത്ത്|സമീപ|આસપાસ|નજીક|ਨੇੜੇ|ਆਸ.?ਪਾਸ|ପାଖ|ଆଖପାଖ", re.I)  # fmt: skip
ILL = re.compile(r"disease|illness|infection|\bpests?\b|रोग|बीमारी|बिमारी|রোগ|நோய்|తెగులు|వ్యాధి|ರೋಗ|രോഗ|રોગ|ਬਿਮਾਰੀ|ਰੋਗ|ରୋଗ", re.I)  # fmt: skip

VIDEO = re.compile(r"(?:video|camera|live)\W?(?: ?call| chat)|v[iy]deo call|वी?डि?यो ?कॉ?ल|व्हिडि[ओय]ो? ?कॉल|वीडियो ?कॉल|कैमरा ?कॉल|ভিডিও ?কল|வீடியோ ?(?:கால்|அழைப்பு)|వీడియో ?కాల్|ವಿ[ಡೀಡಿ]*ಯೋ ?(?:ಕಾಲ್|ಕರೆ)|വീഡിയോ ?(?:കോൾ|കോള്)|વી?િ?ડિ?ય[ોો] ?કૉ?ૉ?લ|વીડિયો ?કૉલ|વિડિયો ?કોલ|ਵੀਡੀਓ ?ਕਾਲ|ଭିଡିଓ ?କଲ", re.I)  # fmt: skip
MARKS = re.compile(r"\bmark|measure|corner|निशान|चिन्ह|नाप|कोन|दाखव", re.I)


PAGE_WORK = {
    "bill": "check_bill: numbers of a sale told here are a mandi slip to check, not money to write down, unless the farmer asks to write it in the accounts; open_camera scans a slip here",
    "health": "field_health: which side is weak, how green the field is, how it changed",
    "near": "disease_near with the crop or disease named; protect_crop puts the first steps on the calendar",
    "label": "check_label for a spoken name; mix_dose for how much to mix; open_camera scans a packet here",
    "claim": "report_loss starts a report; claim_reported once they have told the company, with the number given; show_losses for time left; remove claim deletes one",
    "truck": "show_trucks finds a truck, share_truck opens a new one, join_truck joins one",
}


LEFT = re.compile(
    r"time (?:is )?left|hours? left|how (?:much time|long|many hours)|समय बचा|घंटे बचे|कितना समय|कितने घंटे|किती वेळ|किती तास|কত সময়|কত ঘণ্টা|எவ்வளவு நேரம்|ఎంత సమయం|ఎన్ని గంటలు|"
    r"ಎಷ್ಟು ಸಮಯ|ಎಷ್ಟು ಗಂಟೆ|എത്ര സമയം|എത്ര മണിക്കൂർ|કેટલો સમય|કેટલા કલાક|ਕਿੰਨਾ ਸਮਾਂ|ਕਿੰਨੇ ਘੰਟੇ|କେତେ ସମୟ",
    re.I,
)
MIX = re.compile(
    r"how (?:much|many)\b.*\b(?:pump|tank|mix|need|acre|ml|gram)|dose for|कितना (?:मिला|डाल|घोल|लगेगा)|कितनी (?:दवा|मात्रा)|एक (?:पंप|टंकी)|किती (?:औषध|मिसळ|टाक)|কতটা (?:মেশা|লাগবে)|"
    r"எவ்வளவு (?:கலக்க|மருந்து)|ఎంత (?:కలప|మందు)|ಎಷ್ಟು (?:ಬೆರೆಸ|ಔಷಧ)|എത്ര (?:ചേർക്ക|മരുന്ന)|કેટલી દવા|કેટલું (?:ભેળવ|નાખ)|ਕਿੰਨੀ ਦਵਾਈ|କେତେ (?:ଔଷଧ|ମିଶା)",
    re.I,
)


TRUCK_OUT = re.compile(
    r"(?:leave|get out of|exit|quit) (?:the |this |that |my |shared )*(?:truck|lorry)|(?:ट्रक|गाड़ी) (?:छोड़|से निकल|से हट)|"
    r"ट्रक(?:मधून)? (?:सोड|बाहेर)|ট্রাক (?:ছেড়ে|থেকে বের)|(?:லாரி|டிரக்)\S* (?:விட்டு|வெளியே)|(?:లారీ|ట్రక్)\S* (?:వదిలే|నుంచి బయట)|"
    r"(?:ಲಾರಿ|ಟ್ರಕ್)\S* (?:ಬಿಡು|ಬಿಟ್ಟು|ಹೊರ)|(?:ലോറി|ട്രക്ക്)\S* (?:വിട|ഒഴിവാ)|ટ્રક (?:છોડ|માંથી નીકળ)|ਟਰੱਕ (?:ਛੱਡ|ਵਿੱਚੋਂ ਨਿਕਲ)|ଟ୍ରକ (?:ଛାଡ|ରୁ ବାହାର)",
    re.I,
)
OUT = re.compile(
    r"(?:i(?:'m| am) )?(?:leave|leaving|out|not going|get me out|remove me|मुझे हटाओ|मुझे निकालो|मला काढ)", re.I
)


def asked(ctx: Context) -> Doc | None:
    """Questions that share their words with other pages, so they are settled before those are tried."""
    if len(ctx.said.split()) > 14 or instant.about_app(ctx.said) or has("press", ctx.said):
        return None
    grown = next(iter(crops.mentioned(ctx.said)), None)
    if (name := labels.heard(ctx.said)) and not any(has(word, ctx.said) for word in ("yesterday", "diary", "spent")):
        return {"type": "check_label", "name": name, "crop": grown}
    if ILL.search(ctx.said) and CLOSE.search(ctx.said):
        return {"type": "disease_near", "crop": grown, "problem": ctx.said}
    if ctx.page == "claim" and LEFT.search(ctx.said) and not instant.numbers(instant.clean(ctx.said)):
        return {"type": "show_losses"}
    asks = has("not", ctx.said) or has("ask", ctx.said)
    if not asks and TRUCK_OUT.search(ctx.said) or ctx.page == "truck" and OUT.fullmatch(ctx.said.strip(" .!।")):
        return {"type": "join_truck", "leave": True}
    if ctx.page == "label" and MIX.search(ctx.said):
        return {"type": "mix_dose"}
    if SKY.search(ctx.said) and ctx.page != "health" and not parts.asked(ctx.said) and not MARKS.search(ctx.said):
        return {"type": "field_health"}
    if VIDEO.search(ctx.said) and len(ctx.said.split()) < 12:
        return {"type": "video_call"}
    return None


# ---- the camera call


@tool("{} open a live video call to show something to the camera")
async def video_call(ctx: Context) -> Result:
    return Result(ui={"type": "open", "screen": "call"}, fact="The camera call is open")


# ---- satellite and nearby disease


async def _sky(ctx: Context) -> Doc | None:
    return await weather.forecast(*ctx.here) if ctx.here else None


def health_lines(ctx: Context, found: Doc) -> list[str]:
    reading = found["reading"]
    if not reading:
        return [_tell(ctx, "he_cloud")]
    before = date_word(ctx.language, found["looks"][-2]["day"]) if len(found["looks"]) > 1 else ""
    side = {"fell": reading["fell"], "patch": reading["weak"]}.get(reading["level"], "")
    return [_tell(ctx, f"he_{reading['level']}", day=before, side=_tell(ctx, f"side_{side}") if side else "")]


@tool("{} how green each side of the field is from the satellite", lookup=True)
async def field_health(ctx: Context) -> Result:
    if not ctx.farm["fields"]:
        return Result(ui={"type": "open", "screen": "mark"}, fact=_tell(ctx, "he_none"), lookup=True)
    field = ctx.farm["fields"][0]
    try:
        found = await asyncio.wait_for(satellite.watch(ctx.c.store, field), 9)
    except TimeoutError:
        return Result(
            ui={"type": "open", "screen": "health"},
            fact="The satellite pictures are still loading on the field health page",
            lookup=True,
        )
    return await _card(
        ctx, "health", {**found, "looks": found["looks"][-2:], "name": field["name"]}, health_lines(ctx, found)
    )


def _reported(ctx: Context, rows: list[Doc], crop: str | None, problem: str) -> list[Doc]:
    """The reports that are about the crop or the disease named, in English or in the farmer's words."""
    rows = [row for row in rows if not crop or row["crop"] == crop]
    asked_words = {word for word in re.findall(r"\w+", problem.casefold()) if len(word) > 3} - PLAIN

    def match(row: Doc) -> int:
        names = f"{row['problem']} {farm_words(ctx.language, row['problem'])}".casefold()
        return len(asked_words & set(re.findall(r"\w+", names)))

    best = max(map(match, rows), default=0)
    return [row for row in rows if match(row) == best] if best else rows


PLAIN = {"disease", "diseases", "near", "nearby", "crop", "there", "from", "what", "this", "about", "leaf"}


@tool(
    "{crop?, problem?} crop diseases farmers nearby reported",
    lookup=True,
)
async def disease_near(ctx: Context, crop: AnyCrop = None, problem: str = "") -> Result:
    found = await around.reports(ctx.c.store, ctx.user)
    fits = _reported(ctx, found["rows"], crop, problem)
    if not fits:
        name = crops.label(crop, ctx.language) if crop and found["rows"] else ""
        line = (
            _tell(ctx, "nb_none_crop", crop=name, km=around.REACH) if name else _tell(ctx, "nb_none", km=around.REACH)
        )
        return await _card(ctx, "warn", {**found, "rows": []}, [line])
    found, top = {**found, "rows": fits}, fits[0]
    lines = [
        _tell(
            ctx,
            "nb_some",
            problem=farm_words(ctx.language, top["problem"]),
            crop=crops.label(top["crop"], ctx.language),
            count=top["farmers"],
            km=top["km"],
        )
    ]
    if top["mine"] and top["care"]:
        lines.append(_tell(ctx, "nb_care", now=farm_words(ctx.language, top["care"]["now"][0])))
    return await _card(ctx, "warn", found, lines)


@tool("{crop?, problem?} put first steps against a nearby disease on the calendar")
async def protect_crop(ctx: Context, crop: AnyCrop = None, problem: str = "") -> Result:
    rows = (await around.reports(ctx.c.store, ctx.user))["rows"]
    on_page = " ".join(re.findall(r"\w+", ctx.seen[:160])) if ctx.page == "near" else ""
    fits = [row for row in _reported(ctx, rows, crop, problem or on_page) if row["care"]]
    if not fits:
        raise LookupError(_tell(ctx, "nb_none", km=around.REACH))
    top = next((row for row in fits if row["mine"]), fits[0])
    tasks = [
        await farm.add_task(ctx.c.store, ctx.user, farm_words(ctx.language, line), now().date() + timedelta(days=i + 1), "07:00", crop=top["crop"])
        for i, line in enumerate(top["care"]["now"][:3])
    ]  # fmt: skip
    line = _tell(ctx, "nb_kept", count=len(tasks), crop=crops.label(top["crop"], ctx.language))
    return await _card(
        ctx,
        "warn",
        {"rows": [top], "reach": around.REACH, "placed": True, "kept": True},
        [line],
        [_drop("tasks", row) for row in tasks],
    )


# ---- walking the field


# ---- shared trucks and family


@tool(
    "{mandi?, crop?, quantity?: quintals} shared trucks to a mandi and what they save",
    lookup=True,
)
async def show_trucks(ctx: Context, mandi: str = "", crop: AnyCrop = None, quantity: MaybeNumber = None) -> Result:
    rows = await trucks.browse(ctx.c.store, ctx.user)
    if mandi:
        rows = [row for row in rows if mandi.casefold() in row["mandi"].casefold()]
    rows = [row for row in rows if not crop or row["crop"] == crop]
    if rows and quantity:
        part, alone = trucks.trial(rows[0], min(quantity, 100))
        line = _tell(ctx, "tr_cost", market=_mandi(rows[0]["mandi"]), part=money(part), alone=money(alone))
        return await _card(ctx, "trucks", {"rows": rows[:6]}, [line])
    if rows and mandi:
        return await _card(
            ctx, "trucks", {"rows": rows[:6]}, [_tell(ctx, "tr_to", count=len(rows), market=_mandi(rows[0]["mandi"]))]
        )
    return await _card(
        ctx, "trucks", {"rows": rows[:6]}, [_tell(ctx, "tr_some", count=len(rows)) if rows else _tell(ctx, "tr_none")]
    )


@tool("{crop, quantity: quintals, day?, mandi?} start a shared truck to the mandi")
async def share_truck(
    ctx: Context, crop: Crop, quantity: Money = 10, day: Day | None = None, mandi: str = ""
) -> Result:
    if not instant.numbers(instant.clean(ctx.said)) and ctx.said and await trucks.browse(ctx.c.store, ctx.user):
        return await show_trucks(ctx)
    mine = [row for row in await trucks.browse(ctx.c.store, ctx.user) if row["mine"] and row["crop"] == crop]
    same = next(
        (
            row
            for row in mine
            if (not day or row["day"] == day.isoformat()) and (not mandi or mandi.casefold() in row["mandi"].casefold())
        ),
        None,
    )
    if same and ctx.said:
        return await join_truck(ctx, quantity=quantity, truck=same["mandi"])
    pool = await trucks.create(ctx.c.store, ctx.c.market, ctx.user, crop, min(quantity, 100), day, mandi)
    view = trucks.shown(pool, ctx.user)
    return await _card(
        ctx,
        "trucks",
        {"rows": [view]},
        [_tell(ctx, "tr_made", market=_mandi(pool["mandi"]), km=pool["km"]), *_full(ctx, quantity)],
        [_drop("pools", pool)],
    )


def _full(ctx: Context, quantity: float) -> list[str]:
    return [_tell(ctx, "tr_full", rest=f"{quantity - 100:g}")] if quantity > 100 else []


def _mandi(name: str) -> str:
    return mandi(name)


@tool("{quantity: quintals, truck?: words naming it, leave?: bool} join a shared truck, change the load, or leave")
async def join_truck(ctx: Context, quantity: MaybeNumber = None, truck: str = "", leave: bool = False) -> Result:
    rows = await trucks.browse(ctx.c.store, ctx.user)
    asked_day = instant._day(instant.clean(ctx.said), past=False) if quantity and not leave else None
    if asked_day and rows and not any(row["day"] == asked_day.isoformat() for row in rows):
        goods = next(iter(crops.mentioned(ctx.said)), None) or ctx.main_crop
        return await share_truck(ctx, crop=goods, quantity=quantity, day=asked_day)
    rows = [row for row in rows if not asked_day or row["day"] == asked_day.isoformat()]
    named = [
        {**row, "item": row["crop"], "name": f"{row['mandi']} {' '.join(m['name'] for m in row['members'])}"}
        for row in rows
        if not leave or row["mine"]
    ]
    shown = [row["id"] for card in ctx.past if card["kind"] == "trucks" for row in card["data"].get("rows") or []]
    named.sort(key=lambda row: shown.index(row["id"]) if row["id"] in shown else len(shown))
    found = next(iter(pick(named, truck)), None) or next(iter(named), None)
    if not found:
        raise LookupError(_tell(ctx, "tr_none"))
    step = {"collection": "pools", "id": found["id"]}
    if leave:
        before, _ = await trucks.leave(ctx.c.store, ctx.user, found["id"])
        return await _card(ctx, "trucks", {"rows": []}, [_tell(ctx, "tr_left")], [{**step, "before": before}])
    before, pool = await trucks.join(ctx.c.store, ctx.user, found["id"], min(quantity or 10, 100))
    view = trucks.shown(pool, ctx.user)
    me = next(row for row in view["members"] if row["me"])
    cost = {"market": _mandi(pool["mandi"]), "part": money(me["part"]), "alone": money(me["alone"])}
    line = _tell(ctx, "tr_joined" if me["part"] < me["alone"] else "tr_first", **cost)
    lines = [line, *_full(ctx, quantity or 0)]
    return await _card(ctx, "trucks", {"rows": [view]}, lines, [{**step, "before": before}])


# ---- school, story and looking back


def hours_left(row: Doc) -> float:
    return (datetime.fromisoformat(losses.view(row, None)["ends"]) - now()).total_seconds() / 3600

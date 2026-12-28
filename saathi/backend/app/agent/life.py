"""Voice tools for the newer pages. Each says its answer from facts, in the farmer's language, through `say` lines on its card."""

import asyncio
import math
import re
from datetime import datetime, timedelta
from typing import Annotated, Literal

from pydantic import Field

from app.agent import heard, instant, parts
from app.agent.lexicon import has, tables
from app.agent.manage import pick
from app.agent.spoken import _date as date_word
from app.agent.spoken import farm_words, mandi, money, say
from app.agent.tools import AnyCrop, Context, Crop, Day, MaybeNumber, Money, Result, _drop, tool
from app.core.clock import iso_now, now
from app.core.ids import new_id
from app.domain import crops
from app.services import farm, weather
from app.services.life import (
    around,
    bills,
    family,
    haggle,
    keepsake,
    labels,
    losses,
    replay,
    satellite,
    school,
    trucks,
    voices,
)
from app.store import Doc

CAUSE = Literal[
    "hail", "flood", "cloudburst", "landslide", "lightning_fire", "animals", "cut_rain", "cut_storm", "drought", "pest", "other",
]  # fmt: skip
PIN = Literal["sick", "pest", "dry", "wet", "weed", "broken", "good", "note"]
SEE = Literal["work", "crops", "money", "land"]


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
    '{crop?, cause: "hail"|"flood"|"cloudburst"|"landslide"|"lightning_fire"|"animals"|"cut_rain"|"cut_storm" (cut = already harvested, drying in the field)|"drought"|"pest"|"other", '
    "share?: percent lost, acres?, hours_ago?} bad weather or animals DESTROYED a crop: start the insurance loss report"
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


@tool(
    "{number?: docket or complaint number they were given} the farmer has told the insurance company, so the newest loss report is marked as reported"
)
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
    "{crop, quantity: quintals, rate: per quintal, paid?, commission?, loading?, weighing?, other_cuts?, mandi?, day?} check a mandi sale bill: sums, cuts, fair rate; not a new sale"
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
    "{name: pesticide name or active ingredient, crop?} is this pesticide banned, limited or allowed for the crop",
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
    "{acres?} how much of the scanned medicine to mix: in all and for one spray pump, from the dose printed on the last packet",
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


HAGGLE = {"quality": "good", "other_mandi": "market", "wait": "tomorrow", "bulk": "whole"}
REASON = {
    "quality": re.compile(
        r"quality|clean|dry|fresh|grade|best|अच्छ|साफ|बढ़िया|सूख|चांगल|भाल|ভাল|நல்ல|மంచి|మంచి|ಒಳ್ಳೆ|നല്ല|સાર|ਵਧੀਆ|ਚੰਗ|ଭଲ", re.I
    ),
    "other_mandi": re.compile(
        r"other (?:mandi|market|trader)|another|next (?:mandi|market)|दूसर|दुसर|অন্য|வேறு|ఇంకో|వేరే|ಬೇರೆ|മറ്റ|വേറെ|બીજ|ਦੂਜ|ਹੋਰ ਮੰਡੀ|ଅନ୍ୟ",
        re.I,
    ),
    "wait": re.compile(
        r"\bwait|store|hold|later|रुक|इंतज़ार|इंतजार|बाद में|थांब|नंतर|অপেক্ষা|পরে|காத்திரு|பிறகு|ఆగు|తర్వాత|ಕಾಯ|ನಂತರ|കാത്തിര|പിന്നീട്|રાહ|પછી|ਉਡੀਕ|ਬਾਅਦ|ଅପେକ୍ଷା|ପରେ",
        re.I,
    ),
    "bulk": re.compile(
        r"whole|all of it|full load|bulk|regular|हर बार|पूरा|सारा|सगळ|संपूर्ण|সব|পুরো|முழு|மொத்த|మొత్తం|అంతా|ಪೂರ್ತಿ|ಎಲ್ಲಾ|മുഴുവന|બધ|આખ|ਸਾਰ|ਪੂਰ|ସବୁ|ପୂରା",
        re.I,
    ),
}


def trader_line(language: str, game: Doc, reason: str = "") -> str:
    """The trader's words; the figures come from the game, never from a model."""
    spin = 1 + game["round"] % 2
    values = {
        "crop": crops.label(game["crop"], language),
        "offer": f"₹{money(game['offer'])}",
        "asked": f"₹{money(game.get('asked') or 0)}",
    }
    line = say(language, f"hg_{game['move']}_{spin}", **values)
    return (
        f"{say(language, f'hg_{reason}')} {line}"
        if reason in haggle.REASONS and reason != "none" and not game["done"]
        else line
    )


async def haggle_step(
    ctx: Context,
    crop: str | None = None,
    price: float | None = None,
    reason: str = "",
    accept: bool = False,
    who: str = "",
    leave: bool = False,
) -> tuple[Doc, Doc]:
    """Start a new game, or answer in the one that is going on."""
    game = await keepsake.one(ctx.c.store, ctx.user, "haggle", "now")
    if not game or game["done"] or crop and crop != game["crop"] or not (price or reason or accept or leave):
        chosen = _crop(ctx, crop)
        fair = bills.average(ctx.c.market, chosen, ctx.here, ctx.user.get("state") or "", now().date())
        if not fair:
            raise LookupError(f"no price for {chosen} today")
        best = (game or {}).get("best", 0)
        game = {
            **haggle.start(
                chosen, fair["price"], fair["name"], fair["day"], who=who or (game or {}).get("who") or "sharp"
            ),
            "best": best,
        }
        reason = ""
        if price:
            game = haggle.answer(game, price)
    elif leave:
        game, reason = haggle.leave(game), ""
    else:
        fresh = reason if reason not in game["used"] else ""
        game = haggle.answer(game, price, reason or "none", accept)
        reason = fresh
    line = trader_line(ctx.language, game, reason)
    said = [{"who": "me", "text": ctx.said or (f"₹{money(price)}" if price else "")}] if ctx.said or price else []
    game["log"] = [*game["log"], *said, {"who": "trader", "text": line}][-16:]
    if game["done"]:
        game["best"] = max(game.get("best") or 0, game.get("score") or 0)
    step = await _kept(ctx, "haggle", "now", game)
    return {**game, "line": line}, step


@tool(
    '{crop?, price?: what the farmer asks, reason?: "quality"|"other_mandi"|"wait"|"bulk", accept?: bool only for a clear yes, leave?: true when the farmer refuses for good and goes, trader?: "kind"|"sharp"|"tough" only when a new game should have that trader} practise bargaining with a pretend trader; '
    "also every next offer while the bargaining is going on"
)
async def bargain(
    ctx: Context,
    crop: AnyCrop = None,
    price: MaybeNumber = None,
    reason: Literal["quality", "other_mandi", "wait", "bulk", "none", ""] = "",
    accept: bool = False,
    trader: Literal["kind", "sharp", "tough", ""] = "",
    leave: bool = False,
) -> Result:
    why = next((name for name, words in REASON.items() if words.search(ctx.said)), "")
    accept = accept and not has("not", ctx.said)
    going = "haggle" in (ctx.page, ctx.focus) and reason != "none"
    found = why or (reason if going else "")
    said = instant.numbers(instant.clean(ctx.said))
    game, step = await haggle_step(ctx, crop, price if said else None, found, accept, trader, leave)
    lines = [game["line"]]
    if game["done"] == "deal":
        lines.append(_tell(ctx, "hg_score", score=game["score"], fair=f"₹{money(game['fair'])}"))
        if game["deal"] < game["fair"] * 0.98:
            lines.append(_tell(ctx, "hg_less", amount=money(game["fair"] - game["deal"])))
    elif game["done"] == "left":
        lines.append(_tell(ctx, "hg_held" if game["score"] else "hg_after_walk", fair=f"₹{money(game['fair'])}"))
    elif game["done"]:
        lines.append(_tell(ctx, "hg_after_walk", fair=f"₹{money(game['fair'])}"))
    return await _card(ctx, "haggle", {k: v for k, v in game.items() if k != "log"}, lines, [step])


ELSEWHERE = (
    "spent",
    "sold",
    "remind",
    "tomorrow",
    "open",
    "ask",
    "quintal",
    "weather",
    "alert",
    "diary",
    "sowed",
    "remove",
)


def _still(ctx: Context, page: str) -> bool:
    """The farmer is on this page, or its last card is still open and the words are not about other work."""
    return ctx.page == page or ctx.focus == page and not any(has(kind, ctx.said) for kind in ELSEWHERE)


def haggling(ctx: Context) -> Doc | None:
    """An offer or a reason spoken on the bargaining page needs no model to be understood."""
    if not _still(ctx, "haggle") or len(ctx.said.split()) > (24 if ctx.page == "haggle" else 12):
        return None
    text = instant.clean(ctx.said)
    no = has("not", text) or bool(LOW.search(text))
    if GO.search(text) and ctx.page == "haggle":
        return {"type": "bargain", "leave": True}
    if DEAL.search(text) and not no and not instant.numbers(text) and (ctx.page == "haggle" or len(text.split()) <= 4):
        return {"type": "bargain", "accept": True}
    units = tables()[0]
    amounts = [
        value
        for value, _, end in instant.numbers(text)
        if value >= 50 and not any(units[unit].match(text[end:].lstrip()) for unit in ("quintal", "kg", "acre"))
    ]
    if LOW.search(text):
        # "1000 is too low" repeats his price; it is not what the farmer asks.
        amounts = []
    why = next((name for name, words in REASON.items() if words.search(text)), "")
    crop = (crops.mentioned(text) or [None])[0]
    if no and not amounts and not why and ctx.page == "haggle":
        return {"type": "bargain", "reason": "none"}
    if not amounts and not why and not (crop and ctx.page == "haggle") or has("price", text) and not amounts:
        return None
    return {"type": "bargain", "price": max(amounts, default=None), "reason": why, "crop": crop}


LOW = re.compile(
    r"too (?:low|less|little)|very (?:low|less)|not enough|(?:बहुत|काफी|काफ़ी) कम|कम है|खूप कमी|कमी आहे|খুব কম|কম হ|குறைவு|கம்மி|కూట్టు|தక்குவ|கூட்ட|తక్కువ|ಕಡಿಮೆ|കുറവ|ഓછ|ઓછ|ਘੱਟ|କମ୍",
    re.I,
)
GO = re.compile(
    r"(?:don'?t|do not) (?:want to )?sell|no deal|i(?:'m| am) (?:going|leaving)|leave it|forget it|सौदा नहीं|नहीं बेच|नहीं करना|जा रहा|जा रही|विकणार नाही|सौदा नको|বেচব না|বিক্রি করব না|"
    r"விற்க மாட்ட|வேண்டாம் போ|అమ్మను|ಮಾರಲ್ಲ|ಮಾರುವುದಿಲ್ಲ|വിൽക്കുന്നില്ല|નથી વેચ|નહીં વેચ|ਨਹੀਂ ਵੇਚ|ବିକିବି ନାହିଁ",
    re.I,
)
DEAL = re.compile(
    r"^\W*(?:ok(?:ay)?|yes|done|deal|take it|i (?:accept|agree)|agreed|sold)\b|मंज़ूर|मंजूर|ठीक है|पक्का|सौदा|ले लो|चालेल|मान्य|ঠিক আছে|রাজি|சரி|ஒப்பு|సరే|ఒప్పు|ಸರಿ|ಒಪ್ಪ|ശരി|സമ്മത|બરાબર|મંજૂર|ਠੀਕ ਹੈ|ਮਨਜ਼ੂਰ|ଠିକ୍ ଅଛି|ରାଜି",
    re.I,
)


SIGHTS = {
    "pest": re.compile(
        r"insect|pest|worm|caterpillar|aphid|borer|कीड़|कीड|इल्ली|माहू|অळী|পোকা|பூச்சி|புழு|పురుగు|ಹುಳ|ಕೀಟ|പുഴു|കീട|જીવાત|ઈયળ|ਕੀੜ|ସୁଣ୍ଡି|ପୋକ",
        re.I,
    ),
    "wet": re.compile(
        r"standing water|water ?log|too wet|पानी भर|पानी जमा|पाणी साच|जल जमा|জল জম|தண்ணீர் தேங்|నీరు నిల|ನೀರು ನಿಂತ|വെള്ളം കെട്ടി|પાણી ભરા|ਪਾਣੀ ਖੜ|ପାଣି ଜମ",
        re.I,
    ),
    "dry": re.compile(r"\bdry\b|wilt|crack|सूखा|सूखी|सूख|कोरड|শুকন|শুকি|வறண்ட|காய்ந்|ఎండ|ಒಣ|ഉണങ്ങ|സുക|સૂક|ਸੁੱਕ|ଶୁଖ", re.I),
    "weed": re.compile(r"weed|खरपतवार|घास|तण|গবত|আগাছা|களை|కలుపు|ಕಳೆ|കള|નીંદ|ਨਦੀਨ|ਘਾਹ|ଘାସ|ଅନାବନା", re.I),
    "broken": re.compile(r"broken|leak|damaged|torn|टूट|फट|लीक|तुट|फुट|গলি|ভাঙ|உடைந்|విరిగ|పగిల|ಮುರಿ|ಒಡೆ|പൊട്ടി|તૂટ|ਟੁੱਟ|ଭାଙ୍ଗ", re.I),
    "sick": re.compile(
        r"yellow|spot|sick|disease|rot|curl|पील|दाग|धब्ब|बीमार|रोग|सड़|पिवळ|डाग|হলুদ|দাগ|রোগ|மஞ்சள்|புள்ளி|நோய்|పసుపు|మచ్చ|తెగులు|ಹಳದಿ|ಚುಕ್ಕೆ|ರೋಗ|മഞ്ഞ|പുള്ളി|രോഗ|પીળ|ડાઘ|રોગ|ਪੀਲ|ਧੱਬ|ਰੋਗ|ହଳଦି|ଦାଗ|ରୋଗ",
        re.I,
    ),
    "good": re.compile(
        r"growing well|looks? (?:good|fine|healthy)|all good|अच्छ|बढ़िया|चांगल|ভালো|நன்றாக|బాగ|ಚೆನ್ನಾಗಿ|നന്നായി|સારું|ਵਧੀਆ|ਚੰਗ|ଭଲ",
        re.I,
    ),
}
OVER = re.compile(
    r"\b(?:finish|end|stop|done|complete)\b.*\bwalk\b|\bwalk\b.*\b(?:finish\w*|over|done|end)\b|(?:चक्कर|वॉक|सैर|फेरी).*(?:खत्म|ख़त्म|पूरा|पूरी|बंद|संपव|पूर्ण)",
    re.I,
)


def walking(ctx: Context) -> Doc | None:
    """On the walk page, what the farmer sees becomes a pin at once."""
    if not _still(ctx, "walk") or len(ctx.said.split()) > 24 or has("ask", ctx.said) or "?" in ctx.said:
        return None
    if OVER.search(ctx.said):
        return {"type": "walk", "do": "finish"}
    if has("not", ctx.said):
        # "Not dry", "no insects": what is absent is no pin. The model decides whether there is anything to note.
        return None
    kind = next((name for name, words in SIGHTS.items() if words.search(ctx.said)), "")
    return {"type": "walk_pin", "kind": kind, "text": ctx.said.strip()[:140]} if kind else None


def answering(ctx: Context) -> Doc | None:
    """On the school page a bare number, or "the second one", answers the question."""
    text = instant.clean(ctx.said)
    if not _still(ctx, "school") or len(text.split()) > 5:
        return None
    found = re.search(r"(?<!\d)[1-3](?!\d)", text)
    number = found[0] if found else next((n for n, words in PLACE.items() if words.search(ctx.said)), "")
    return {"type": "lesson", "answer": number} if number and not TEACH.search(ctx.said) else None


TEACH = re.compile(
    r"teach|lesson|learn|tell me about|सिखा|सीख|पाठ|बताओ|शिकव|शिका|শেখা|শিখ|পাঠ|கற்|பாடம்|சொல்லிக்கொடு|నేర్ప|పాఠం|ಕಲಿಸ|ಪಾಠ|പഠിപ്പ|പാഠ|શીખ|પાઠ|ਸਿਖਾ|ਸਬਕ|ଶିଖା|ପାଠ",
    re.I,
)
PLACE = {
    "1": re.compile(r"\bfirst\b|पहला|पहली|पहिल|প্রথম|முதல்|మొదట|ಮೊದಲ|ആദ്യ|પહેલ|ਪਹਿਲ|ପ୍ରଥମ", re.I),
    "2": re.compile(r"\bsecond\b|दूसर|दुसर|দ্বিতীয়|இரண்டா|రెండ|ಎರಡನೇ|രണ്ടാ|બીજ|ਦੂਜ|ଦ୍ୱିତୀୟ", re.I),
    "3": re.compile(r"\bthird\b|तीसर|तिसर|তৃতীয়|மூன்றா|మూడ|ಮೂರನೇ|മൂന്നാ|ત્રીજ|ਤੀਜ|ତୃତୀୟ", re.I),
}
PICTURED = {
    "report_loss", "show_losses", "check_bill", "check_label", "bargain", "farm_radio", "crop_talk", "field_health", "disease_near",
    "walk", "walk_pin", "show_trucks", "share_truck", "join_truck", "show_family", "invite_family", "change_family", "lesson",
    "look_back", "season_story",
}  # fmt: skip
GOING_ON = {"haggle": "haggle", "walk": "walk", "lesson": "school"}
SKY = re.compile(r"satellite|सैटेलाइट|सेटेलाइट|उपग्रह|উপগ্রহ|স্যাটেলাইট|செயற்கைக்கோள்|சாட்டிலைட்|ఉపగ్రహ|శాటిలైట్|ಉಪಗ್ರಹ|ಸ್ಯಾಟಲೈಟ್|ഉപഗ്രഹ|സാറ്റലൈറ്റ്|ઉપગ્રહ|સેટેલાઇટ|ਸੈਟੇਲਾਈਟ|ଉପଗ୍ରହ|ସାଟେଲାଇଟ", re.I)  # fmt: skip
CLOSE = re.compile(r"\bnear(?:by| me| us| my)?\b|around (?:me|us|here)|close to (?:me|us|my)|neighbou?r|आस.?पास|आसपास|पड़ोस|जवळपास|जवळ|আশেপাশে|কাছে|அருகில்|பக்கத்தில்|దగ్గర|చుట్టుపక్కల|ಹತ್ತಿರ|ಅಕ್ಕಪಕ್ಕ|അടുത്ത്|സമീപ|આસપાસ|નજીક|ਨੇੜੇ|ਆਸ.?ਪਾਸ|ପାଖ|ଆଖପାଖ", re.I)  # fmt: skip
ILL = re.compile(r"disease|illness|infection|\bpests?\b|रोग|बीमारी|बिमारी|রোগ|நோய்|తెగులు|వ్యాధి|ರೋಗ|രോഗ|રોગ|ਬਿਮਾਰੀ|ਰੋਗ|ରୋଗ", re.I)  # fmt: skip

VIDEO = re.compile(r"(?:video|camera|live)\W?(?: ?call| chat)|v[iy]deo call|वी?डि?यो ?कॉ?ल|व्हिडि[ओय]ो? ?कॉल|वीडियो ?कॉल|कैमरा ?कॉल|ভিডিও ?কল|வீடியோ ?(?:கால்|அழைப்பு)|వీడియో ?కాల్|ವಿ[ಡೀಡಿ]*ಯೋ ?(?:ಕಾಲ್|ಕರೆ)|വീഡിയോ ?(?:കോൾ|കോള്)|વી?િ?ડિ?ય[ોો] ?કૉ?ૉ?લ|વીડિયો ?કૉલ|વિડિયો ?કોલ|ਵੀਡੀਓ ?ਕਾਲ|ଭିଡିଓ ?କଲ", re.I)  # fmt: skip
NEWS = re.compile(r"\bnews\b|\bradio\b|खबर|ख़बर|समाचार|रेडियो|बातम्या|খবর|রেডিও|செய்தி|ரேடியோ|వార్త|రేడియో|ಸುದ್ದಿ|ರೇಡಿಯೋ|വാർത്ത|റേഡിയോ|સમાચાર|રેડિયો|ਖ਼ਬਰ|ਖਬਰ|ਰੇਡੀਓ|ଖବର|ରେଡିଓ", re.I)  # fmt: skip
MARKS = re.compile(r"\bmark|measure|corner|निशान|चिन्ह|नाप|कोन|दाखव", re.I)


PAGE_WORK = {
    "bill": "check_bill: numbers of a sale told here are a mandi slip to check, not money to write down, unless the farmer asks to write it in the accounts; open_camera scans a slip here",
    "health": "field_health: which side is weak, how green the field is, how it changed",
    "family": "invite_family adds a person who will see this farm, join_family uses a code the farmer was given, show_family says who sees what, change_family opens or closes a door or stops sharing",
    "near": "disease_near with the crop or disease named; protect_crop puts the first steps on the calendar",
    "label": "check_label for a spoken name; mix_dose for how much to mix; open_camera scans a packet here",
    "claim": "report_loss starts a report; claim_reported once they have told the company, with the number given; show_losses for time left; remove claim deletes one",
    "truck": "show_trucks finds a truck, share_truck opens a new one, join_truck joins one",
    "school": "lesson",
    "haggle": "bargain",
    "walk": "walk and walk_pin",
    "story": "season_story and look_back",
    "radio": "farm_radio",
}


def focus(card: Doc) -> str:
    """The page whose work goes on after this card, so the next words are read as part of it."""
    done = card["data"].get("done") or card["data"].get("ended")
    return "" if done else GOING_ON.get(card["kind"], "")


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


def family_code(said: str) -> str:
    """The eight letters and digits of a join code, written together or spelt out one by one."""
    text = said.upper()
    for found in re.findall(r"(?<![A-Z0-9])(?:[A-Z0-9][ -]?){7}[A-Z0-9](?![A-Z0-9])", text):
        code = re.sub(r"[ -]", "", found)
        spelt = len(re.findall(r"[ -]", found)) in (0, 7)
        if spelt and re.search(r"\d", code) and re.search(r"[A-Z]", code) and set(code) <= set(family.LETTERS):
            return code
    return ""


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
    if code := family_code(ctx.said):
        return {"type": "join_family", "code": code}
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
    if NEWS.search(ctx.said) and ctx.page != "radio" and not has("open", ctx.said):
        return {"type": "farm_radio"}
    return None


# ---- the camera call


@tool(
    "{} open a live video call: the farmer shows a plant, packet, bill, insect or machine to the camera and talks about it"
)
async def video_call(ctx: Context) -> Result:
    return Result(ui={"type": "open", "screen": "call"}, fact="The camera call is open")


# ---- radio, talking crop, satellite and nearby disease


async def _sky(ctx: Context) -> Doc | None:
    return await weather.forecast(*ctx.here) if ctx.here else None


@tool(
    "{} farm news of today, the farmer's own radio show: weather, work, prices, a tip; any request to hear the news or the radio",
    lookup=True,
)
async def farm_radio(ctx: Context) -> Result:
    sky, near = await asyncio.gather(_sky(ctx), around.reports(ctx.c.store, ctx.user))
    parts = voices.radio(ctx.c.market, ctx.user, ctx.farm, sky, near, ctx.language)
    return await _card(ctx, "radio", {"parts": parts}, [part["text"] for part in parts])


@tool(
    '{crop?, about?: "hello"|"need"|"water"|"cut"|"fear"} the crop itself talks, for "how is my tomato feeling" or "talk to my crop": how it feels, what it needs, thirst, when to cut, what it fears',
    lookup=True,
)
async def crop_talk(
    ctx: Context, crop: AnyCrop = None, about: Literal["hello", "need", "water", "cut", "fear"] = "hello"
) -> Result:
    crop = crop or crops.resolve(ctx.crop or "")
    grown = next((row for row in ctx.farm["crops"] if not crop or row["crop"] == crop), None)
    if not grown:
        raise LookupError("this crop is not started yet; start it first")
    sky, near = await asyncio.gather(_sky(ctx), around.reports(ctx.c.store, ctx.user))
    talk = voices.crop_says(grown, sky, near, ctx.farm["tasks"], ctx.language)
    return await _card(ctx, "croptalk", {**talk, "about": about}, [talk["lines"][about]])


def health_lines(ctx: Context, found: Doc) -> list[str]:
    reading = found["reading"]
    if not reading:
        return [_tell(ctx, "he_cloud")]
    before = date_word(ctx.language, found["looks"][-2]["day"]) if len(found["looks"]) > 1 else ""
    side = {"fell": reading["fell"], "patch": reading["weak"]}.get(reading["level"], "")
    return [_tell(ctx, f"he_{reading['level']}", day=before, side=_tell(ctx, f"side_{side}") if side else "")]


@tool("{} how green and healthy each side of the field looks from the satellite, and what changed", lookup=True)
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
    "{crop?, problem?: disease or pest named} crop diseases that farmers nearby reported, how far and which side",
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


@tool("{crop?, problem?} put the first steps against a disease reported nearby on the calendar, one a day")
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

WALK_ENDS = 6 * 3600


@tool('{do: "start"|"finish"|"cancel"} start, finish or drop a walk through the field with pins', lookup=False)
async def walk(ctx: Context, do: Literal["start", "finish", "cancel"] = "start") -> Result:
    now_walk = await keepsake.one(ctx.c.store, ctx.user, "walk", "now")
    if do == "start":
        # A walk left open for hours is finished first, so its pins still become work.
        old = now_walk and (now() - datetime.fromisoformat(now_walk["began"])).total_seconds() > WALK_ENDS
        if old and now_walk["pins"]:
            await _finish(ctx, now_walk)
        fresh = (
            {"began": iso_now(), "crop": ctx.main_crop, "pins": [], "track": []} if old or not now_walk else now_walk
        )
        step = await _kept(ctx, "walk", "now", fresh)
        result = await _card(ctx, "walk", fresh, [_tell(ctx, "wk_start")], [step])
        result.ui = {"type": "open", "screen": "walk"}
        return result
    if not now_walk:
        raise LookupError(_tell(ctx, "wk_none"))
    if do == "cancel":
        step = await _kept(ctx, "walk", "now", None)
        return Result(
            await ctx.save("removed", {"total": 1, "rows": [], "what": "walk"}, undo=[step]), fact="The walk is dropped"
        )
    return await _finish(ctx, now_walk)


async def _finish(ctx: Context, now_walk: Doc) -> Result:
    names = {kind: _tell(ctx, f"pin_{kind}") for kind in keepsake.PINS}
    made = await keepsake.finish_walk(ctx.c.store, ctx.user, now_walk, _tell(ctx, "wk_title"), names)
    step = await _kept(ctx, "walk", "now", None)
    undo = [step, _drop("entries", made["entry"]), *(_drop("tasks", row) for row in made["tasks"])]
    undo.append({"collection": "kept", "id": keepsake.kept_id(ctx.user, "walks", made["walk"]["key"])})
    line = _tell(ctx, "wk_done", count=len(now_walk["pins"]), tasks=len(made["tasks"]))
    return await _card(ctx, "walk", {**made["walk"], "over": True}, [line], undo)


@tool(
    '{text, kind: "sick"|"pest"|"dry"|"wet"|"weed"|"broken"|"good"|"note"} on a field walk: pin what the farmer sees at this spot'
)
async def walk_pin(ctx: Context, kind: PIN = "note", text: Annotated[str, Field(max_length=140)] = "") -> Result:
    now_walk = await keepsake.one(ctx.c.store, ctx.user, "walk", "now") or {
        "began": iso_now(),
        "crop": ctx.main_crop,
        "pins": [],
        "track": [],
    }
    pin = {"id": new_id("p")[-6:], "kind": kind, "text": text.strip(), "at": iso_now()}
    step = await _kept(ctx, "walk", "now", {**now_walk, "pins": [*now_walk["pins"], pin][-40:]})
    what = f"{_tell(ctx, f'pin_{kind}')}, {text}" if text else _tell(ctx, f"pin_{kind}")
    return await _card(
        ctx, "walk", {**now_walk, "pins": [*now_walk["pins"], pin]}, [_tell(ctx, "wk_pin", what=what)], [step]
    )


# ---- shared trucks and family


@tool(
    "{mandi?: only trucks going there, crop?, quantity?: quintals, to say what it would cost} shared trucks near the farmer to a mandi, who is in and what it saves",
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


@tool(
    '{crop, quantity: quintals, day?, mandi?} start a shared truck to the mandi: "share a truck for 12 quintal onion", "let us send our crop together"; not a market post'
)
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


@tool(
    "{quantity: quintals, truck?: words such as the crop, mandi or farmer name, leave?: bool} join a shared truck, change the load, or leave it"
)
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


@tool(
    "{name?: one person} which family members see the farm and what each may see, and farms the farmer sees",
    lookup=True,
)
async def show_family(ctx: Context, name: str = "") -> Result:
    found = await family.view(ctx.c.store, ctx.user)
    joined = [row for row in found["members"] if row["status"] == "joined"]
    asked_for = pick(joined, name) if name else []
    lines = [
        _tell(ctx, "fm_who", name=row["name"], doors=", ".join(_tell(ctx, f"door_{door}") for door in row["sees"]))
        if row["sees"]
        else _tell(ctx, "fm_nothing", name=row["name"])
        for row in (asked_for or joined)[:4]
    ]
    return await _card(ctx, "family", found, lines or [_tell(ctx, "fm_none")])


@tool(
    "{code: 8 letters and digits} the farmer was GIVEN a code and wants to see someone else's farm, such as 'join my father's farm'"
)
async def join_family(ctx: Context, code: Annotated[str, Field(min_length=6, max_length=20)]) -> Result:
    try:
        link = await family.join(ctx.c.store, ctx.user, family_code(ctx.said) or code)
    except (LookupError, ValueError):
        found = await family.view(ctx.c.store, ctx.user)
        return await _card(ctx, "family", found, [_tell(ctx, "fm_badcode")])
    found = await family.view(ctx.c.store, ctx.user)
    return await _card(ctx, "family", found, [_tell(ctx, "fm_in", name=link["farmer"] or link["name"])])


@tool(
    '{name, relation?, sees?: list of "work"|"crops"|"money"|"land"} let a family member see the farm: makes a join code'
)
async def invite_family(
    ctx: Context,
    name: Annotated[str, Field(min_length=1, max_length=40)],
    relation: str = "",
    sees: list[SEE] | None = None,
) -> Result:
    link = await family.invite(ctx.c.store, ctx.user, name, relation, sees or ["work", "crops", "land"])
    found = await family.view(ctx.c.store, ctx.user)
    line = _tell(ctx, "fm_code", name=name, code=" ".join(link["code"]))
    return await _card(
        ctx,
        "family",
        {**found, "fresh": link["code"], "name": name},
        [line],
        [{"collection": "links", "id": link["id"]}],
    )


@tool(
    '{name, open?: list of "work"|"crops"|"money"|"land", close?: list of the same, stop?: true only to end all sharing} open or close what a family member sees, or stop sharing with them'
)
async def change_family(
    ctx: Context,
    name: str = "",
    open: list[SEE] | None = None,
    close: list[SEE] | None = None,
    sees: list[SEE] | None = None,
    stop: bool = False,
) -> Result:
    rows = (await family.view(ctx.c.store, ctx.user))["members"]
    found = next(iter(pick(rows, name)), None) if name else None
    if not found:
        # "Stop sharing with him" means the person spoken about last.
        last = next(
            (card["act"].get("name") for card in ctx.past if "family" in card.get("act", {}).get("type", "")), ""
        )
        found = next(iter(pick(rows, last)), None) if last and not (name and name.isascii() and len(name) > 4) else None
    shut = close and set(found["sees"] if found else ()) <= set(close)
    doors = (open or close or sees) and not (stop and shut)
    if not found or not stop and not doors:
        names = ", ".join(row["name"] for row in rows) or "nobody yet"
        raise LookupError(f"no family member called {name}; the list has {names}")
    seen = [door for door in [*(sees or found["sees"]), *(open or [])] if door not in (close or [])]
    before, _ = await family.change(ctx.c.store, ctx.user, found["id"], seen, end=stop and not doors)
    view = await family.view(ctx.c.store, ctx.user)
    line = _tell(ctx, "fm_end" if stop and not doors else "fm_sees", name=found["name"])
    return await _card(ctx, "family", view, [line], [{"collection": "links", "id": found["id"], "before": before}])


# ---- school, story and looking back


QUIZ_WAITS = 600


async def lessons_for(ctx: Context, crop: str | None = None) -> list[Doc]:
    grown = next((row for row in ctx.farm["crops"] if not crop or row["crop"] == crop), None)
    chosen = crop or (grown or {}).get("crop") or ctx.main_crop or "wheat"
    rows = school.lessons(chosen, (grown or {}).get("stage", 0), ctx.language)
    if not grown:
        rows = [row for row in rows if row["art"] != "stage"]
    return school.progress(rows, await keepsake.every(ctx.c.store, ctx.user, "school"))


@tool(
    '{name?: a disease or subject to learn about, topic?: "stage"|"food"|"water"|"enemy"|"spray"|"cover"|"price", crop?, answer?: 1-3 or the words of the chosen answer} farm school: teach a short lesson and ask its question; '
    "with answer when the farmer replies to the quiz",
)
async def lesson(ctx: Context, topic: str = "", crop: AnyCrop = None, answer: str = "", name: str = "") -> Result:
    at = await keepsake.one(ctx.c.store, ctx.user, "school_at", "now")
    fresh = bool(at) and (now() - datetime.fromisoformat(at["when"])).total_seconds() < QUIZ_WAITS
    if answer and fresh and "school" in (ctx.page, ctx.focus) and not TEACH.search(ctx.said):
        rows = await lessons_for(ctx, at["crop"])
        row = next((row for row in rows if row["id"] == at["lesson"]), None)
        if row and at["quiz"] < len(row["quiz"]) and chosen_option(row["quiz"][at["quiz"]], answer) >= 0:
            return await _answer(ctx, at, row, answer)
    rows = await lessons_for(ctx, crop)
    todo = [row for row in rows if not row["badge"]] or rows
    subject = {word for word in re.findall(r"\w+", f"{name} {ctx.said}".casefold()) if len(word) > 3} - PLAIN

    def fits(row: Doc) -> int:
        care = str(row.get("care") or "").replace("_", " ")
        return len(subject & set(re.findall(r"\w+", f"{row['title']} {care}".casefold())))

    named = max((row for row in rows if row["art"] == "enemy"), key=fits, default=None)
    named = named if named and fits(named) else None
    row = named or next((row for row in (*todo, *rows) if topic and row["art"] == topic), todo[0])
    chosen = crop or (ctx.farm["crops"][0]["crop"] if ctx.farm["crops"] else ctx.main_crop or "wheat")
    await _kept(
        ctx, "school_at", "now", {"crop": chosen, "lesson": row["id"], "quiz": 0, "right": 0, "when": iso_now()}
    )
    return await _card(
        ctx,
        "lesson",
        {**row, "at": 0, "crop": chosen},
        [row["title"] + ".", *row["cards"][:3], _question(ctx, row["quiz"][0])],
    )


def _question(ctx: Context, quiz: Doc) -> str:
    return _tell(
        ctx, "sc_ask", ask=quiz["ask"], options=" ".join(f"{i}: {text}." for i, text in enumerate(quiz["options"], 1))
    )


def chosen_option(quiz: Doc, answer: str) -> int:
    """The option meant by "2", "the second" or the words of the answer; -1 when none fits."""
    digit = re.search(r"\d+", instant.clean(answer))
    if digit and 1 <= int(digit[0]) <= len(quiz["options"]) and digit[0] not in quiz["options"]:
        return int(digit[0]) - 1
    words = set(re.findall(r"\w+", answer.casefold()))
    points = [len(words & set(re.findall(r"\w+", text.casefold()))) for text in quiz["options"]]
    top = max(points, default=0)
    return points.index(top) if top and points.count(top) == 1 else -1


async def _answer(ctx: Context, at: Doc, row: Doc, answer: str) -> Result:
    quiz = row["quiz"][at["quiz"]]
    right = chosen_option(quiz, answer) == quiz["answer"]
    lines = [_tell(ctx, "sc_right") if right else _tell(ctx, "sc_wrong", answer=quiz["options"][quiz["answer"]])]
    at = {**at, "quiz": at["quiz"] + 1, "right": at["right"] + right, "when": iso_now()}
    step = await _kept(ctx, "school_at", "now", at)
    undo = [step]
    if at["quiz"] < len(row["quiz"]):
        lines.append(_question(ctx, row["quiz"][at["quiz"]]))
    else:
        badge = at["right"] >= school.PASS * len(row["quiz"])
        undo.append(
            await _kept(
                ctx,
                "school",
                row["id"],
                {
                    "score": at["right"],
                    "total": len(row["quiz"]),
                    "badge": badge or row["badge"],
                    "day": iso_now()[:10],
                },
            )
        )
        lines.append(_tell(ctx, "sc_badge" if badge else "sc_again"))
    return await _card(
        ctx,
        "lesson",
        {
            **row,
            "at": at["quiz"],
            "right": right,
            "badge": row["badge"] or at["right"] >= school.PASS * len(row["quiz"]) and at["quiz"] >= len(row["quiz"]),
            "crop": at["crop"],
        },
        lines,
        undo,
    )


@tool(
    "{crop?, weeks?: how long they ask about} look back at own sales: what waiting some weeks would have paid, and the dearest month",
    lookup=True,
)
async def look_back(ctx: Context, crop: AnyCrop = None, weeks: MaybeNumber = None) -> Result:
    found = replay.season(ctx.c.market, ctx.user, ctx.farm["entries"], crop)
    if crop and not found["rows"]:
        found = replay.season(ctx.c.market, ctx.user, ctx.farm["entries"], None)
    if not found["rows"]:
        return await _card(ctx, "replay", found, [_tell(ctx, "rp_none")])
    row = found["missed"] or found["rows"][0]
    values = {
        "crop": crops.label(row["crop"], ctx.language),
        "day": date_word(ctx.language, row["day"]),
        "rate": f"₹{money(row['rate'])}",
    }
    asked_for = next((point for point in row["points"] if weeks and point["week"] == round(weeks)), None)
    point = asked_for if asked_for and asked_for["gain"] > 0 else None if asked_for else row["best"]
    lines = [
        _tell(ctx, "rp_better", **values, weeks=point["week"], gain=money(point["gain"])) + " " + _tell(ctx, "rp_cost")
        if point
        else _tell(ctx, "rp_not", **values, weeks=asked_for["week"], gain=money(abs(asked_for["gain"])))
        if asked_for
        else _tell(ctx, "rp_best", **values)
    ]
    if found["top"]:
        lines.append(
            _tell(
                ctx,
                "rp_month" if found["years"] >= replay.YEARS else "rp_month_one",
                crop=crops.label(found["crop"], ctx.language),
                month=_tell(ctx, f"m{found['top']['month']}"),
            )
        )
    return await _card(ctx, "replay", {**found, "rows": found["rows"][:4], "row": row}, lines)


@tool("{crop?} make the film of a season from sowing to harvest, to watch or share", lookup=True)
async def season_story(ctx: Context, crop: AnyCrop = None) -> Result:
    rows = await ctx.c.store.find("crops", user_id=ctx.user["id"], limit=60) if crop else []
    row = max((row for row in rows if row["crop"] == crop), key=lambda row: row["sown"], default={})
    found = await keepsake.story(ctx.c.store, ctx.user, row.get("id", ""))
    if not found:
        return Result(ui={"type": "open", "screen": "story"}, fact=_tell(ctx, "st_none"), lookup=True)
    line = _tell(ctx, "st_ready", crop=crops.label(found["crop"], ctx.language), days=found["days"])
    return await _card(ctx, "story", found, [line])


def hours_left(row: Doc) -> float:
    return (datetime.fromisoformat(losses.view(row, None)["ends"]) - now()).total_seconds() / 3600

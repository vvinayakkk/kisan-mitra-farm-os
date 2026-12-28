"""Voice tools for the newer pages. Each says its answer from facts, in the farmer's language, through `say` lines on its card."""

import asyncio
import re
from datetime import datetime, timedelta
from itertools import permutations
from typing import Annotated, Literal

from pydantic import Field

from app.agent import instant, parts
from app.agent.lexicon import has
from app.agent.manage import pick
from app.agent.spoken import _date as date_word
from app.agent.spoken import farm_words, mandi, money, say
from app.agent.tools import AnyCrop, Context, Crop, Day, MaybeNumber, Money, Result, _drop, tool
from app.core.clock import iso_now, now
from app.core.ids import new_id
from app.domain import crops
from app.services import weather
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

CAUSE = Literal["hail", "flood", "cloudburst", "landslide", "lightning_fire", "animals", "cut_rain", "cut_storm"]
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
    '{crop?, cause: "hail"|"flood"|"cloudburst"|"landslide"|"lightning_fire"|"animals"|"cut_rain"|"cut_storm" (cut = already harvested, drying in the field), '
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
    return await _card(ctx, "loss", view, [first, _tell(ctx, "ls_photo")], [step])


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
    """A sale told on the bill page is a slip to check: which number is the quantity, the rate and the money paid."""
    told = [value for value, *_ in instant.numbers(instant.clean(said))][:4]
    crop = (crops.mentioned(said) or [crops.resolve(str(action.get("crop") or ""))])[0]
    if not crop or len(told) < 2:
        return action
    for quantity, rate, paid in permutations(told, 3):
        if quantity < rate and 0.5 <= paid / (quantity * rate or 1) <= 1.05:
            return {"type": "check_bill", "crop": crop, "quantity": quantity, "rate": rate, "paid": paid}
    return {"type": "check_bill", "crop": crop, "quantity": min(told[:2]), "rate": max(told[:2])}


def bill_lines(ctx: Context, bill: Doc) -> list[str]:
    flags = {row["kind"]: row for row in bill["flags"]}
    lines = [_tell(ctx, "bl_sum", amount=money(flags["sum"]["amount"])) if "sum" in flags else _tell(ctx, "bl_fine")]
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
    gross = quantity * rate
    if paid is not None and paid < gross * 0.2:
        said = [value for value, *_ in instant.numbers(instant.clean(ctx.said))]
        paid = next((value for value in said if gross * 0.2 <= value <= gross * 1.1 and value != rate), None)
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
    key = new_id("bil")[-8:].replace("-", "x")
    step = await _kept(ctx, "bills", key, bill)
    return await _card(ctx, "bill", {**bill, "key": key}, bill_lines(ctx, bill), [step])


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
    return lines[:3] or [_tell(ctx, "lb_fine" if found.get("photo") else "lb_clear", name=found.get("name"))]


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
        found["level"] = "fine"
    return await _card(ctx, "label", found, label_lines(ctx, found))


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
) -> tuple[Doc, Doc]:
    """Start a new game, or answer in the one that is going on."""
    game = await keepsake.one(ctx.c.store, ctx.user, "haggle", "now")
    if not game or game["done"] or crop and crop != game["crop"] or not (price or reason or accept):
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
    '{crop?, price?: what the farmer asks, reason?: "quality"|"other_mandi"|"wait"|"bulk", accept?: bool, trader?: "kind"|"sharp"|"tough" only when a new game should have that trader} practise bargaining with a pretend trader; '
    "also every next offer while the bargaining is going on"
)
async def bargain(
    ctx: Context,
    crop: AnyCrop = None,
    price: MaybeNumber = None,
    reason: Literal["quality", "other_mandi", "wait", "bulk", "none", ""] = "",
    accept: bool = False,
    trader: Literal["kind", "sharp", "tough", ""] = "",
) -> Result:
    heard = next((name for name, words in REASON.items() if words.search(ctx.said)), "")
    going = "haggle" in (ctx.page, ctx.focus) and reason != "none"
    found = heard or (reason if going else "")
    said = instant.numbers(instant.clean(ctx.said))
    game, step = await haggle_step(ctx, crop, price if said else None, found, accept, trader)
    lines = [game["line"]]
    if game["done"] == "deal":
        lines.append(_tell(ctx, "hg_score", score=game["score"], fair=f"₹{money(game['fair'])}"))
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
    if DEAL.search(text) and not instant.numbers(text) and (ctx.page == "haggle" or len(text.split()) <= 4):
        return {"type": "bargain", "accept": True}
    amounts = [value for value, *_ in instant.numbers(text) if value >= 50]
    why = next((name for name, words in REASON.items() if words.search(text)), "")
    crop = (crops.mentioned(text) or [None])[0]
    if not amounts and not why and not (crop and ctx.page == "haggle") or has("price", text) and not amounts:
        return None
    return {"type": "bargain", "price": max(amounts, default=None), "reason": why, "crop": crop}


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
    kind = next((name for name, words in SIGHTS.items() if words.search(ctx.said)), "")
    return {"type": "walk_pin", "kind": kind, "text": ctx.said.strip()[:140]} if kind else None


def answering(ctx: Context) -> Doc | None:
    """On the school page a bare number, or "the second one", answers the question."""
    text = instant.clean(ctx.said)
    if not _still(ctx, "school") or len(text.split()) > 5:
        return None
    found = re.search(r"(?<!\d)[1-3](?!\d)", text)
    number = found[0] if found else next((n for n, words in PLACE.items() if words.search(ctx.said)), "")
    return {"type": "lesson", "answer": number} if number else None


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
    "family": "invite_family adds a person, change_family opens or closes a door or stops sharing",
    "near": "disease_near, or add_task to protect the crop",
    "label": "check_label for a spoken name; open_camera scans a packet here",
    "claim": "report_loss",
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


def asked(ctx: Context) -> Doc | None:
    """Questions that share their words with other pages, so they are settled before those are tried."""
    if len(ctx.said.split()) > 14 or instant.about_app(ctx.said) or has("press", ctx.said):
        return None
    if (name := labels.heard(ctx.said)) and not has("yesterday", ctx.said) and not has("diary", ctx.said):
        return {"type": "check_label", "name": name}
    if ILL.search(ctx.said) and CLOSE.search(ctx.said):
        return {"type": "disease_near"}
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
    side = reading["fell"] or reading["weak"]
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


@tool("{} crop diseases that farmers nearby reported, how far and which side", lookup=True)
async def disease_near(ctx: Context) -> Result:
    found = await around.reports(ctx.c.store, ctx.user)
    if not found["rows"]:
        return await _card(ctx, "warn", found, [_tell(ctx, "nb_none", km=around.REACH)])
    top = found["rows"][0]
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


# ---- walking the field


@tool('{do: "start"|"finish"|"cancel"} start, finish or drop a walk through the field with pins', lookup=False)
async def walk(ctx: Context, do: Literal["start", "finish", "cancel"] = "start") -> Result:
    now_walk = await keepsake.one(ctx.c.store, ctx.user, "walk", "now")
    if do == "start":
        fresh = now_walk or {"began": iso_now(), "crop": ctx.main_crop, "pins": [], "track": []}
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


@tool("{} shared trucks near the farmer to a mandi, who is in and what it saves", lookup=True)
async def show_trucks(ctx: Context) -> Result:
    rows = await trucks.browse(ctx.c.store, ctx.user)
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
    pool = await trucks.create(ctx.c.store, ctx.c.market, ctx.user, crop, min(quantity, 100), day, mandi)
    view = trucks.shown(pool, ctx.user)
    return await _card(
        ctx, "trucks", {"rows": [view]}, [_tell(ctx, "tr_made", market=_mandi(pool["mandi"]))], [_drop("pools", pool)]
    )


def _mandi(name: str) -> str:
    return mandi(name)


@tool(
    "{quantity: quintals, truck?: words such as the crop, mandi or farmer name, leave?: bool} join a shared truck, change the load, or leave it"
)
async def join_truck(ctx: Context, quantity: MaybeNumber = None, truck: str = "", leave: bool = False) -> Result:
    rows = await trucks.browse(ctx.c.store, ctx.user)
    named = [
        {**row, "item": row["crop"], "name": f"{row['mandi']} {' '.join(m['name'] for m in row['members'])}"}
        for row in rows
        if not leave or row["mine"]
    ]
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
    line = _tell(ctx, "tr_joined", market=_mandi(pool["mandi"]), part=money(me["part"]), alone=money(me["alone"]))
    return await _card(ctx, "trucks", {"rows": [view]}, [line], [{**step, "before": before}])


@tool("{} which family members see the farm, and farms the farmer sees", lookup=True)
async def show_family(ctx: Context) -> Result:
    found = await family.view(ctx.c.store, ctx.user)
    names = ", ".join(row["name"] for row in found["members"] if row["status"] == "joined")
    return await _card(ctx, "family", found, [_tell(ctx, "fm_some", names=names) if names else _tell(ctx, "fm_none")])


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
    name: str,
    open: list[SEE] | None = None,
    close: list[SEE] | None = None,
    sees: list[SEE] | None = None,
    stop: bool = False,
) -> Result:
    rows = (await family.view(ctx.c.store, ctx.user))["members"]
    found = next(iter(pick(rows, name)), None)
    shut = close and set(found["sees"] if found else ()) <= set(close)
    doors = (open or close or sees) and not (stop and shut)
    if not found or not stop and not doors:
        raise LookupError(f"no family member called {name}, or nothing to change")
    seen = [door for door in [*(sees or found["sees"]), *(open or [])] if door not in (close or [])]
    before, _ = await family.change(ctx.c.store, ctx.user, found["id"], seen, end=stop and not doors)
    view = await family.view(ctx.c.store, ctx.user)
    line = _tell(ctx, "fm_end" if stop and not doors else "fm_sees", name=found["name"])
    return await _card(ctx, "family", view, [line], [{"collection": "links", "id": found["id"], "before": before}])


# ---- school, story and looking back


async def lessons_for(ctx: Context, crop: str | None = None) -> list[Doc]:
    grown = next((row for row in ctx.farm["crops"] if not crop or row["crop"] == crop), None)
    chosen = crop or (grown or {}).get("crop") or ctx.main_crop or "wheat"
    rows = school.lessons(chosen, (grown or {}).get("stage", 0), ctx.language)
    return school.progress(rows, await keepsake.every(ctx.c.store, ctx.user, "school"))


@tool(
    '{topic?: "stage"|"food"|"water"|"enemy"|"spray"|"cover"|"price", crop?, answer?: 1-3 or the words of the chosen answer} farm school: teach a short lesson and ask its question; '
    "with answer when the farmer replies to the quiz",
)
async def lesson(ctx: Context, topic: str = "", crop: AnyCrop = None, answer: str = "") -> Result:
    at = await keepsake.one(ctx.c.store, ctx.user, "school_at", "now")
    if answer and at and "school" in (ctx.page, ctx.focus):
        rows = await lessons_for(ctx, at["crop"])
        row = next((row for row in rows if row["id"] == at["lesson"]), None)
        if row and at["quiz"] < len(row["quiz"]):
            return await _answer(ctx, at, row, answer)
    rows = await lessons_for(ctx, crop)
    todo = [row for row in rows if not row["badge"]] or rows
    row = next((row for row in (*todo, *rows) if topic and row["art"] == topic), todo[0])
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
    return points.index(max(points)) if max(points, default=0) else -1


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


@tool("{crop?} look back at own sales: what waiting some weeks would have paid, and the dearest month", lookup=True)
async def look_back(ctx: Context, crop: AnyCrop = None) -> Result:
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
    lines = [
        _tell(ctx, "rp_better", **values, weeks=row["best"]["week"], gain=money(row["best"]["gain"]))
        if row["best"]
        else _tell(ctx, "rp_best", **values)
    ]
    if found["top"]:
        lines.append(
            _tell(
                ctx,
                "rp_month",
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

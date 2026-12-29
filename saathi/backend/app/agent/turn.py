"""One spoken turn: hear, decide, do the work, speak. Events go out as soon as each part is ready."""

import asyncio
import base64
import json
import re
import time
import unicodedata
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import datetime

from app.agent import eyes, heard, instant, life, parts, prompt, scene, spoken, tools, touch, trail
from app.agent.lexicon import has, pick
from app.agent.splitter import ReplySplitter
from app.core.clock import now
from app.core.ids import new_id
from app.domain import crops
from app.providers.errors import ProviderNotConfigured, ProviderUnavailable
from app.services import doctor, farm, schemes, weather
from app.services.container import Container
from app.services.life.labels import sound
from app.store import Doc
from app.voice.languages import resolve
from app.voice.sentences import SentenceBuffer

Event = dict[str, object]
MAX_ACTIONS = 14
HISTORY = 8
TALK_SECONDS = 900
WAITING_SECONDS = 900
JUNK = re.compile(r"\\n|[*#`]|\{.*|\[\s*\{.*|\"?actions\"?\s*:.*", re.S)
REPEATABLE = {
    "open_screen",
    "use_screen",
    "where_am_i",
    "go_back",
    "scroll",
    "whatsapp",
    "undo",
    "show_steps",
} | tools.LOOKUPS
KEEPS = {"track_scheme", "have_paper", "add_due", "pay_due", "set_stock", "change_alert"}
LIFE = {
    "report_loss", "claim_reported", "protect_crop", "check_bill", "share_truck", "join_truck",
}  # fmt: skip
SAVES = (
    KEEPS | LIFE | {"add_money", "add_task", "add_harvest", "add_diary", "price_alert", "start_crop", "update_profile"}
)
# A question may look anything up but writes none of these.
WRITES = SAVES | {
    "post_listing",
    "remember",
    "add_due",
    "pay_due",
    "set_stock",
    "change_alert",
    "change_last",
    "finish_task",
    "report_loss",
    "track_scheme",
    "have_paper",
    "share_truck",
    "join_truck",
}
TOLD = {
    "whatsapp", "post_listing", "remove", "change_task", "make_offer", "answer_offer", "call", "show_paper", "download",
    "open_camera", "use_screen", "open_screen", "set_friend", "undo_last", "change_last", "never_mind", "speak_pace", "fill_form", "where_am_i", "go_back", "scroll", "compare_schemes",
    *KEEPS, *LIFE,
}  # fmt: skip
FROM_FACTS = {
    "weather",
    "crop",
    "guide",
    "ledger",
    "schemes",
    "spray",
    "water",
    "dose",
    "grow",
    "list",
    "listings",
    "offers",
    "camera",
    "land",
    "profile",
    "form",
    "file",
    "contact",
    "here",
    "kept",
}
CHANGE = re.compile(
    r"\bwhy\b|\b(?:changed?|trend|history|fall(?:ing)?|fell|drop(?:ped|ping)?|ris(?:e|ing)|rose|moved)\b|क्यों|बदला|बदली|गिर|बढ़|का कसा|"
    r"का (?:कमी|वाढ|उतर)|बदलला|কেন|বদল|ஏன்|மாறி|எப்படி மாற|ఎందుకు|మారి|ಯಾಕೆ|ಏಕೆ|ಬದಲಾ|എന്തുകൊണ്ട്|മാറി|કેમ|બદલા|ਕਿਉਂ|ਬਦਲ|କାହିଁକି|ବଦଳ",
    re.I,
)
SCHEME_ASK = re.compile(
    r"\b(?:papers?|documents?|apply|eligible|qualify)\b|कागज|काग़ज़|दस्तावेज|आवेदन कैसे|पात्र|कागदपत्र|अर्ज कसा|কাগজ|আবেদন|ஆவண|விண்ணப்ப|పత్రాల|దరఖాస్తు|ದಾಖಲೆ|ಅರ್ಜಿ|രേഖ|അപേക്ഷ|કાગળ|દસ્તાવેજ|અરજી|ਕਾਗਜ਼|ਦਸਤਾਵੇਜ਼|କାଗଜ|ଆବେଦନ",
    re.I,
)
BARE = {"type": "update_profile"}
WORK_WORDS = ("mark", "due", "remove", "whatsapp", "listing", "press", "move", "look")
FORCED = {
    "start_crop",
    "show_price",
    "sell_advice",
    "find_scheme",
    "show_weather",
    "spray_time",
    "water_need",
    "what_to_grow",
}
DOSE = re.compile(
    r"\d[\d.,]*\s*(?:-|to|से|ते)?\s*[\d.]*\s*(?:ml|m\.l\.|millilit\w*|gm?|grams?|मि\.?ली\.?|मिली\w*|एमएल|ग्राम|ग्रॅम|মিলি|গ্রাম|மில்லி|மி\.?லி|கிராம்|మి\.?లీ|మిల్లీ|గ్రా\w*|"
    r"ಮಿ\.?ಲೀ|ಮಿಲಿ|ಗ್ರಾಂ|മില്ലി|മി\.?ലി|ഗ്രാം|મિલી|મિ\.?લી|ગ્રામ|ਮਿਲੀ|ਗ੍ਰਾਮ|ମିଲି|ଗ୍ରାମ)(?!\w)",
    re.I,
)
HEAD = {"update_profile", "undo_last", "remove", "change_last"}
SPOKEN_BACK = {"add_money", "add_harvest", "price_alert", "start_crop"}
POINTS = {"check_symptoms", "check_label", "check_bill", "open_camera", "add_task", "add_diary", "post_listing", "show_crop", "remember", "use_screen", "press"}  # fmt: skip
SEEN = re.compile(r"\s*\[?(say|do|sick|label|bill)\]\s*", re.I)
LEADS: dict[str, deque[str]] = defaultdict(lambda: deque(maxlen=8))
LEAD_AFTER = 1.9
OVER = ("voice", "chat")
SUBJECTS = (
    "price",
    "sell",
    "sold",
    "weather",
    "rain",
    "sick",
    "spray",
    "water",
    "spent",
    "got",
    "remind",
    "scheme",
    "trust",
    "sample",
    "press",
    "look",
)
OPENS = ("open", "page", "unlock", "part", "calculator", "press")
LOST = re.compile(
    r"(?:not|n't|unable to|cannot) (?:quite )?(?:understand|catch|get that|hear)|"
    r"did ?n.t (?:get|catch)|repeat that|say (?:it|that) again|समझ (?:नहीं|में नहीं|पाय)|फिर से (?:बोल|कह|बता)|समजल[ें]* नाही|পুনরায় বল|"
    r"বুঝতে পার(?:ি|লাম|ছি)|புரியவில்லை|అర్థం కాలేదు|ಅರ್ಥವಾಗ(?:ಲಿಲ್ಲ|ಿಲ್ಲ)|മനസ്സിലായില്ല|સમજાયું નહીં|ਸਮਝ ਨਹੀਂ|ବୁଝି ?ପାରି",
    re.I,
)


WORDING_PATIENCE = 0.7
WORDING_LIMIT = 4.0


def numbers(text: str) -> set[float]:
    """Figures in any Indian script; commas and small counts do not matter."""
    plain = "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in text)
    return {float(found.replace(",", "")) for found in re.findall(r"\d[\d,]*(?:\.\d+)?", plain)}


def true_to(line: str, known: set[float]) -> bool:
    """False when a spoken figure of 100 or more is not in the facts."""
    return all(any(abs(value - fact) <= 0.51 for fact in known) for value in numbers(line) if value >= 100)


@dataclass
class TurnInput:
    user: Doc
    language: str
    text: str | None = None
    audio: bytes | None = None
    mime: str = "audio/webm"
    speak: bool = True
    screen: str = "home"
    form: str = ""
    crop: str = ""
    seen: str = ""
    page: str = ""
    controls: list[Doc] = field(default_factory=list)
    trail: list[Doc] = field(default_factory=list)
    step: int = 0
    before: str = ""
    shown: list[str] = field(default_factory=list)
    frame: bytes | None = None
    sight: str = ""
    shows: str = ""
    inside: Doc = field(default_factory=dict)
    points: list[str] = field(default_factory=list)


ADD_WORK = "Add work"
EXPLAIN = {"type": "explain_page"}


async def _nothing() -> AsyncIterator[str]:
    for part in ():
        yield part


class Turn:
    def __init__(self, container: Container, data: TurnInput) -> None:
        self.c = container
        self.data = data
        self.user = data.user
        self.language = resolve(data.language).code
        self.began = time.perf_counter()
        self.marks: dict[str, int] = {}
        self.misread = False
        self.spoken: list[str] = []
        self.voices: list[asyncio.Task[bytes | None]] = []
        self.sent = 0
        self.pictured = False
        self.did: list[list[str]] = []
        self.done_before: list[list[str]] = []
        self.openings: list[str] = []
        self.known: set[float] = set()

    def _mark(self, name: str) -> None:
        self.marks.setdefault(name, round((time.perf_counter() - self.began) * 1000))

    async def run(self) -> AsyncIterator[Event]:
        """The turn's events, with a few words about the request first when the answer takes long."""
        queue: asyncio.Queue[Event | None] = asyncio.Queue()

        async def pump() -> None:
            try:
                async for event in self._work():
                    await queue.put(event)
            finally:
                await queue.put(None)

        work = asyncio.create_task(pump())
        lead: asyncio.Task[None] | None = None
        try:
            while (event := await queue.get()) is not None:
                if event["type"] == "transcript" and event["text"] and self.data.speak and not self.data.step:
                    lead = asyncio.create_task(self._lead(str(event["text"]), queue))
                if event["type"] in ("audio", "done") and lead:
                    lead.cancel()
                yield event
            await work
        finally:
            for job in (work, lead):
                if job and not job.done():
                    job.cancel()
            await asyncio.gather(*(job for job in (work, lead) if job), return_exceptions=True)

    async def _lead(self, said: str, queue: asyncio.Queue[Event | None]) -> None:
        began, used = time.perf_counter(), LEADS[self.user["id"]]
        model = self.c.settings.llm_model
        payload = {
            "model": model, "messages": scene.lead(said, self.language, list(used)), "temperature": 1.0,
            "max_completion_tokens": 200, **prompt.model_options(model),
        }  # fmt: skip
        with suppress(ProviderUnavailable, ProviderNotConfigured):
            if self.c.writer.configured and not self.language.startswith("en"):
                raw = "".join(
                    [
                        part
                        async for part in self.c.writer.stream(
                            {"messages": payload["messages"], "max_completion_tokens": 60, "temperature": 0.5}
                        )
                    ]
                )
            else:
                raw = await self.c.groq.complete(payload)
            line = JUNK.sub("", raw.strip().split("\n")[0]).strip(" \"'")
            if not line or len(line) > 90 or re.search(r"\d", line):
                return
            audio = await self.c.tts.speak(line, self.language) if self.c.tts.configured else None
            await asyncio.sleep(max(0.0, LEAD_AFTER - (time.perf_counter() - began)))
            if not self.spoken:
                used.append(line)
                await queue.put(
                    {"type": "lead", "text": line, "audio": base64.b64encode(audio).decode() if audio else None}
                )

    async def _work(self) -> AsyncIterator[Event]:
        store, uid = self.c.store, self.user["id"]
        kept = asyncio.create_task(farm.snapshot(store, self.user))
        recent = asyncio.create_task(store.find("messages", user_id=uid, limit=HISTORY + 12))
        cards = asyncio.create_task(store.find("cards", user_id=uid, status="waiting", limit=3))
        sky = asyncio.create_task(self._sky())
        done = asyncio.create_task(store.find("cards", user_id=uid, limit=8))
        jobs: list[asyncio.Task] = [kept, recent, cards, sky, done]
        try:
            text = await self._hear()
            if text is None:
                yield {"type": "error", "code": "stt_failed"}
                return
            yield {"type": "transcript", "text": text}
            if not text:
                yield {"type": "error", "code": "empty"}
                return
            ctx = tools.Context(
                self.c, self.user, await kept, self.language, self.data.screen, text,
                crop=self.data.crop, seen=self.data.seen, page=self.data.page, controls=self.data.controls,
                trail=self.data.trail, inside=self.data.inside, step=self.data.step, before=self.data.before,
            )  # fmt: skip
            waiting = self._fresh(await cards)
            ctx.past = await done
            latest = self._same_talk(self._latest(await recent))
            replies = [row["text"] for row in latest if row.get("role") == "assistant" and row.get("text")]
            self.openings = [" ".join(line.split()[:4]) for line in replies[:4]]
            self.known = numbers(f"{text} {' '.join(self.data.shown)}")
            ctx.known = self.known
            aimed = bool(self.data.sight and self.data.frame and not self.data.step)
            puzzled = replies and not self.data.step and not self.data.frame and heard.puzzled(text)
            found = None if puzzled or aimed and self.data.sight != "do" else self._quick(ctx, bool(waiting))
            if not found and not puzzled and not self.data.frame and (scheme := self._scheme_meant(text, latest)):
                found = instant.Match("work", [{"type": "find_scheme", "query": scheme}])
            if not found and not puzzled and not self.data.frame and self._dues_meant(ctx, replies):
                found = instant.Match("work", [{"type": "show_list", "what": "dues"}])
            if puzzled:
                self.known |= numbers(replies[0])
                async for event in self._told(scene.simpler(ctx, replies[0]), 0):
                    yield event
                if not self.spoken:
                    async for event in self._say([replies[0]]):
                        yield event
            elif self.data.shown and not self.data.step and not found and self._wants_more(text):
                async for event in self._explain(ctx, latest, sky):
                    yield event
            elif found and found.actions[:1] == [EXPLAIN]:
                async for event in self._walk(ctx, latest):
                    yield event
            elif found and not (self.data.frame and self._shows(found)):
                async for event in self._instant(ctx, found, waiting):
                    yield event
            elif self.data.frame and not self.data.step:
                async for event in self._see(ctx, latest, waiting, sky):
                    yield event
            else:
                async for event in self._think(ctx, latest, waiting, sky):
                    yield event
            if not self.spoken and not self.pictured and not self.data.step:
                async for event in self._say([spoken.say(self.language, "help")]):
                    yield event
            async for event in self._drain():
                yield event
            self._mark("done")
            yield {"type": "done", "timings": self.marks}
            await self._keep(text, latest)
        finally:
            for job in (*jobs, *self.voices):
                if not job.done():
                    job.cancel()
            await asyncio.gather(*jobs, *self.voices, return_exceptions=True)

    async def _see(
        self,
        ctx: tools.Context,
        recent: list[Doc],
        waiting: Doc | None,
        sky: asyncio.Task[Doc | None],
    ) -> AsyncIterator[Event]:
        """One question on the camera call. The first line says which work it needs, the rest is spoken at once."""
        image = self.data.frame or b""
        page_text, ctx.seen = ctx.seen, ""
        facts, _ = prompt.context(ctx, sky.result() if sky.done() else None, None, None)
        self.known |= numbers(facts)
        history = [row for row in reversed(recent[:HISTORY]) if row.get("text")]
        model = self.c.settings.vision_model
        payload = {**eyes.options(model), "messages": eyes.talk(ctx, image, facts, history)}
        kind, text, buffer = "", "", SentenceBuffer()
        check: asyncio.Task[Doc] | None = None
        if self.data.sight:
            kind, text = self.data.sight, self.data.shows
            check = self._check(ctx, kind, image)
        try:
            async for delta in self.c.groq._stream_model(payload) if not kind else _nothing():
                self._mark("model")
                text += delta
                if not kind:
                    tag = SEEN.match(text)
                    if not tag and len(text) < 14:
                        continue
                    kind, text = (tag[1].lower(), text[tag.end() :]) if tag else ("say", text)
                    if kind != "do":
                        yield {"type": "sight", "kind": kind}
                    check = self._check(ctx, kind, image)
                    delta = text
                if kind in ("label", "bill"):
                    break
                if kind != "do":
                    async for event in self._say(buffer.feed(delta)):
                        yield event
        except ProviderUnavailable:
            kind = kind or "do"
        if kind == "do":
            ctx.seen = f"The camera shows ('this' means it): {text.strip()[:300]}. {page_text}"[:1900]
            async for event in self._think(ctx, recent, waiting, sky):
                yield event
            return
        async for event in self._say(buffer.flush()):
            yield event
        self.pictured = True
        if not check:
            return
        try:
            found = await check
        except ProviderUnavailable:
            return
        if kind == "sick":
            if found["plant"]:
                await doctor.keep(ctx.c.store, self.user, found)
            yield {"type": "scan", "scan": found}
        elif found.get(kind):
            yield {"type": "card", "card": await ctx.save(kind, found)}
            async for event in self._say(found["say"]):
                yield event
        elif not self.spoken and found.get("seen"):
            async for event in self._say([found["seen"]]):
                yield event

    @staticmethod
    def _shows(found: instant.Match) -> bool:
        """Work whose words may point at the picture, such as "note this"."""
        return any(action["type"] in POINTS for action in found.actions)

    def _check(self, ctx: tools.Context, kind: str, image: bytes) -> asyncio.Task[Doc] | None:
        if kind == "sick":
            model = self.c.settings.vision_model
            return asyncio.create_task(
                doctor.examine(self.c.groq, model, image, "image/jpeg", resolve(self.language), ctx.crop or None)
            )
        reader = {"label": eyes.label, "bill": eyes.bill}.get(kind)
        return asyncio.create_task(reader(ctx, image)) if reader else None

    @staticmethod
    def _wants_more(said: str) -> bool:
        """True for "explain this in detail", false when the words bring a new subject."""
        return bool(scene.MORE.search(said)) and len(said.split()) <= 9 and not crops.mentioned(said)

    async def _walk(self, ctx: tools.Context, recent: list[Doc]) -> AsyncIterator[Event]:
        """Mitra explains the open page itself, in the same voice, pointing at each part as it speaks."""
        points = self.data.points
        yield {"type": "ui", "action": {"type": "point"}}
        opened, use = touch.inside(ctx.inside), trail.PURPOSE.get(ctx.page or ctx.screen, "the farm")
        self.known |= numbers(f"{ctx.seen} {opened}")
        talk = [row for row in reversed(recent[:HISTORY]) if row.get("text")]
        async for event in self._told(scene.walk(ctx, points, opened, use, talk), len(points)):
            yield event

    async def _explain(
        self, ctx: tools.Context, recent: list[Doc], sky: asyncio.Task[Doc | None]
    ) -> AsyncIterator[Event]:
        """Keeps the picture on the screen and talks through it; each sentence says which part it is about."""
        self.pictured = True
        facts, _ = prompt.context(ctx, sky.result() if sky.done() else None, None, None)
        self.known |= numbers(facts)
        talk = [row for row in reversed(recent[:HISTORY]) if row.get("text")]
        async for event in self._told(scene.explain(ctx, self.data.shown, facts, talk), len(self.data.shown)):
            yield event

    async def _told(self, messages: list[Doc], parts: int) -> AsyncIterator[Event]:
        model = self.c.settings.llm_model
        payload = {
            "model": model,
            "messages": messages,
            "temperature": 0.6,
            "max_completion_tokens": 900,
            **prompt.model_options(model),
        }
        rest, part = "", 0
        with suppress(ProviderUnavailable):
            async for delta in self._worded(payload):
                rest += delta
                *lines, rest = rest.split("\n")
                for line in lines:
                    part = self._part(line, part, parts)
                    async for event in self._say(self._sentences(line), part):
                        yield event
        async for event in self._say(self._sentences(rest), self._part(rest, part, parts)):
            yield event

    @staticmethod
    def _part(line: str, now: int, most: int) -> int:
        found = scene.TAG.search(line)
        number = int(found[1]) if found else now
        return number if 0 < number <= most else now

    @staticmethod
    def _sentences(line: str) -> list[str]:
        buffer = SentenceBuffer()
        plain = scene.TAG.sub("", line).strip(" -•")
        return [*buffer.feed(plain), *buffer.flush()] if plain else []

    @staticmethod
    def _quick(ctx: tools.Context, waiting: bool) -> instant.Match | None:
        """Work that needs no model to decide. Page steps in progress and page fields always do."""
        if ctx.step:
            return None
        if heard.refused(ctx.said):
            return instant.Match("work", [{"type": "never_mind"}])
        if not waiting and heard.bare_removal(ctx.said) and not touch.direct(ctx.said, ctx.controls):
            return instant.Match("undo", [{"type": "undo_last"}])
        if "bill" in (ctx.page, ctx.screen) and not heard.MONEY.search(ctx.said) and (told := heard.slip(ctx.said)):
            return instant.Match("work", [told])
        if Turn._about_page(ctx):
            return instant.Match("work", [{"type": "start_tour"} if scene.TOUR.search(ctx.said) else EXPLAIN])
        if day := Turn._calendar_day(ctx):
            return instant.Match("work", [day])
        if here := life.asked(ctx):
            return instant.Match("work", [here])
        pressed = (
            None
            if instant.about_app(ctx.said)
            else touch.filled(ctx.said, ctx.controls)
            or touch.direct(ctx.said, ctx.controls)
            or touch.unlocked(ctx.said, ctx.controls)
        )
        inside = None if pressed or instant.about_app(ctx.said) else Turn._inside(ctx)
        if inside:
            return inside
        if pressed:
            return instant.Match("work", [pressed])
        if ctx.controls and has("press", ctx.said) and not instant.about_app(ctx.said):
            return None
        if "bill" in (ctx.page, ctx.screen) and len(instant.numbers(ctx.said)) > 1:
            return None
        if ctx.page in life.PAGE_WORK and (own := touch.named(ctx.said, ctx.controls)):
            return instant.Match("work", [own])
        found = instant.match(ctx.said, waiting)
        if found and heard.only_asks(ctx.said) and any(action["type"] in WRITES for action in found.actions):
            return None
        if found or ctx.screen in OVER:
            return found
        same = touch.named(ctx.said, ctx.controls)
        return instant.Match("work", [same]) if same else None

    @staticmethod
    def _about_page(ctx: tools.Context) -> bool:
        """The farmer wants the open page explained. The page then explains itself, in fixed words, so nothing is made up."""
        said = ctx.said
        if ctx.screen == "call" or not scene.about_page(said, ctx.screen not in OVER):
            return False
        if instant.about_app(said) or has("whereami", said) or crops.mentioned(said) or instant.numbers(said):
            return False
        named = pick(2, said)
        return ctx.page in named if named else not any(has(word, said) for word in SUBJECTS)

    @staticmethod
    def _calendar_day(ctx: tools.Context) -> Doc | None:
        """ "Open 3 January": the day itself decides, never a guess at a button."""
        here = ctx.page == "calendar"
        # "Third Jan" is often heard as "third jam".
        said = re.sub(r"\bjam\b", "jan", ctx.said, flags=re.I) if here else ctx.said
        if len(said.split()) > 10 or any(
            has(word, said) for word in ("ask", "move", "remove", "remind", "spent", "sold", "price")
        ):
            return None
        rest = set(touch._words(instant.undated(instant.clean(said))))
        labels = [set(touch._words(row["label"])) for row in ctx.controls if ADD_WORK in (row.get("en"), row["label"])]
        add = here and any(label <= rest and len(rest) - len(label) < 4 for label in labels)
        # Only a date and nothing else, with no box waiting for one, means that day.
        bare = len(said.split()) < 4 and "box" not in ctx.inside and instant.undated(said) != said
        pages = [page for page in pick(2, said) if page not in ("calendar", "crops")]
        if pages and not add or not (add or bare or has("open", said) if here else has("page", said)):
            return None
        day = instant.named_day(said)
        if not day or not here and not (re.search(r"\d", instant.clean(said)) or "calendar" in pick(2, said)):
            return None
        return {"type": "open_screen", "screen": "calendar", "day": day.isoformat(), **({"part": "add"} if add else {})}

    @staticmethod
    def _inside(ctx: tools.Context) -> instant.Match | None:
        """A tab or calculator opened by its name. Anything more in the sentence is done once it is open."""
        found = parts.find(ctx.said, ctx.page or ctx.screen) if parts.asked(ctx.said) else None
        if not found:
            return None
        more = bool(instant.numbers(ctx.said)) or instant.several(ctx.said)
        grown = crops.mentioned(ctx.said)
        return instant.Match(
            "work",
            [
                {
                    "type": "open_screen",
                    "screen": found[0],
                    "part": found[1],
                    "crop": grown[0] if grown else None,
                    "more": more,
                }
            ],
        )

    async def _hear(self) -> str | None:
        if self.data.text is not None:
            return self.data.text.strip()[:1500]
        try:
            result = await self.c.stt.transcribe(self.data.audio or b"", self.data.mime, self.language)
        except (ProviderUnavailable, ProviderNotConfigured):
            return None
        finally:
            self._mark("stt")
        # "Add" is often heard as "ad", which means nothing on a farm.
        return re.sub(r"\b([Aa])d\b(?!\.)", r"\1dd", result.text.strip())

    async def _sky(self) -> Doc | None:
        if not self.user.get("lat"):
            return None
        return await weather.forecast(self.user["lat"], self.user["lon"])

    @staticmethod
    def _latest(rows: list[Doc]) -> list[Doc]:
        return sorted(rows, key=lambda row: -row.get("ts", 0))

    def _same_talk(self, rows: list[Doc]) -> list[Doc]:
        """The talk going on now. What was said to the camera means nothing elsewhere, and old talk is over."""
        calling, since = self.data.screen == "call", time.time() - TALK_SECONDS
        return [row for row in rows if (row.get("via") == "call") == calling and row.get("ts", 0) > since]

    @staticmethod
    def _stay(ctx: tools.Context, action: Doc) -> Doc | None:
        """The screen changes only when the farmer asks for it; otherwise the answer is told where they are."""
        if action["type"] == "start_tour" and not scene.TOUR.search(ctx.said):
            action = EXPLAIN
        if action["type"] == "explain_page" and (ctx.step or not scene.about_page(ctx.said, True)):
            return None
        if action["type"] != "open_screen" or ctx.step or action.get("more") or any(has(w, ctx.said) for w in OPENS):
            return action
        name, values = tools.IN_VOICE.get(str(action.get("screen")), ("", {}))
        return {"type": name, **values, **({"crop": action["crop"]} if action.get("crop") else {})} if name else None

    @staticmethod
    def _fresh(cards: list[Doc]) -> Doc | None:
        for card in cards:
            with suppress(ValueError, KeyError):
                if (now() - datetime.fromisoformat(card["ts"])).total_seconds() < WAITING_SECONDS:
                    return card
        return None

    # ---- without the model

    async def _instant(self, ctx: tools.Context, found: instant.Match, waiting: Doc | None) -> AsyncIterator[Event]:
        if found.kind in ("yes", "no") and waiting:
            if found.kind == "yes":
                card = await tools.confirm(self.c, self.user, waiting)
            else:
                card = await self.c.store.put("cards", {**waiting, "status": "dismissed"})
            yield {"type": "card", "card": card}
            line = spoken.say(self.language, found.kind)
            async for event in self._after(ctx, [f"{card['kind']} {card['status']}: {card['data']}"], [line]):
                yield event
            return
        if found.kind == "welcome":
            self.pictured = True
            line = spoken.say(self.language, "welcome")
            async for event in self._after(ctx, ["The farmer thanked you; answer warmly in a few words"], [line]):
                yield event
            return
        results = await asyncio.gather(*(tools.run(ctx, action) for action in found.actions))
        for result in results:
            for event in self._shown(result):
                yield event
        self._mark("tools")
        async for event in self._report(ctx, list(results)):
            yield event

    async def _report(self, ctx: tools.Context, results: list[tools.Result]) -> AsyncIterator[Event]:
        """The model words every reply afresh; the plain lines keep it exact and stand in when it is slow or wrong."""
        if any(result.ui and (result.ui.get("more") or result.ui["type"] == "tour") for result in results):
            return
        worked = [r for r in results if not r.fact.startswith("show_steps not done: ")]
        results = worked or results
        lines = spoken.answer(results, self.language) or []
        facts = [r.fact for r in results if r.fact]
        if self.data.sight:
            # The live call words the answer itself, so it gets the plain facts at once.
            self.known |= numbers(" ".join(facts))
            async for event in self._say(facts or lines):
                yield event
            return
        telling = all(r.card["kind"] in FROM_FACTS if r.card else r.ui for r in results)
        if facts and CHANGE.search(ctx.said) and all(" Since " in fact for fact in facts):
            telling = True
            facts = [f"{fact.split(':')[0]}, how it moved. Since {fact.split(' Since ')[1]}" for fact in facts]
            facts.append("Say how far it moved from then to now; if asked why, give the likely reason as a usual one")
        plain = [
            r.card["status"] == "undone"
            if r.card
            else r.fact.endswith("?")
            or (r.ui or {}).get("type") in ("back", "scroll")
            or bool((r.ui or {}).get("name"))
            for r in results
        ]
        if lines and all(plain):
            async for event in self._say(lines):
                yield event
            return
        if lines and not telling and any(spoken.plainly(r.card) for r in results if r.card):
            async for event in self._say(lines):
                yield event
            return
        async for event in self._after(ctx, facts if facts and telling else lines or facts, lines):
            yield event

    # ---- with the model

    async def _think(
        self, ctx: tools.Context, recent: list[Doc], waiting: Doc | None, sky: asyncio.Task[Doc | None]
    ) -> AsyncIterator[Event]:
        with suppress(TimeoutError):
            await asyncio.wait_for(asyncio.shield(sky), 0.6)
        form = await self.c.store.get("forms", f"frm_{self.user['id']}_{self.data.form}") if self.data.form else None
        self.done_before = [did for row in recent[:HISTORY] for did in map(json.loads, row.get("did") or [])]
        facts, known = prompt.context(ctx, sky.result() if sky.done() else None, waiting, form)
        self.known |= numbers(facts)
        history = prompt.answered(recent[:HISTORY])
        if "On the voice screen:" in self.data.seen and scene.MORE.search(ctx.said):
            history = []
        model = self.c.settings.llm_model
        payload = {
            "model": model, "messages": prompt.messages(ctx, facts, history), "temperature": 0.0,
            "max_completion_tokens": 1200, **prompt.model_options(model),
        }  # fmt: skip
        splitter, buffer = ReplySplitter(), SentenceBuffer()
        work: list[asyncio.Task[tools.Result]] = []
        shown = 0
        speak_after = down = started = claimed = False
        try:
            async for delta in self.c.groq.quick(payload):
                self._mark("model")
                chunk = splitter.feed(delta)
                if (chunk or splitter.has_actions) and not started and self._empty(ctx, splitter):
                    break
                if splitter.has_actions and not started:
                    started = True
                    work, speak_after = self._start(ctx, splitter, known)
                    self._mark("actions")
                    if claimed := not work and self.misread:
                        break
                    if speak_after:
                        break
                if chunk and not speak_after:
                    lines = buffer.feed(chunk)
                    if claimed := not work and not self.spoken and self._claims(ctx, lines):
                        break
                    async for event in self._say(lines):
                        yield event
                while shown < len(work) and work[shown].done():
                    for event in self._shown(work[shown].result()):
                        yield event
                    shown += 1
        except ProviderUnavailable:
            pass
        if not splitter.text.strip():
            try:
                splitter.feed(await self.c.groq.complete({**payload, "model": self.c.settings.llm_fallback_model}))
            except ProviderUnavailable:
                down = True
        if (
            not work
            and not self.spoken
            and (claimed or self._empty(ctx, splitter) or self._claims(ctx, [splitter.spoken]))
        ):
            buffer = SentenceBuffer()
            splitter = await self._second_try(payload) or splitter
            down = down or self._empty(ctx, splitter) and not has("ask", ctx.said)
            if down:
                splitter = ReplySplitter()
        if not work and not self.spoken:
            tail = splitter.finish()
            # Nothing was said yet, so the whole reply is still to be spoken.
            buffer, tail = SentenceBuffer(), splitter.spoken or tail
            work, speak_after = self._start(ctx, splitter, known)
            if tail and not speak_after:
                async for event in self._say(buffer.feed(tail)):
                    yield event
        if not speak_after:
            async for event in self._say(buffer.flush()):
                yield event
        if not work:
            missed = [a for a in instant.rescue(ctx.said) if not self.spoken or a["type"] in SAVES | {"start_crop"}]
            work = [asyncio.create_task(tools.run(ctx, action)) for action in missed]
            speak_after = bool(work)
        results = []
        for index, job in enumerate(work):
            result = await job
            results.append(result)
            if index >= shown:
                for event in self._shown(result):
                    yield event
        self._mark("tools")
        failed = [r for r in results if " not done: " in r.fact]
        if self.spoken or len(failed) < len(results):
            failed = [r for r in failed if not r.fact.startswith("show_steps")]
        if failed:
            again = [a for a in instant.rescue(ctx.said) if any(r.fact.startswith(a["type"]) for r in failed)]
            fixed = await asyncio.gather(*(tools.run(ctx, action) for action in again))
            for result in fixed:
                for event in self._shown(result):
                    yield event
            if fixed:
                results = failed = [*(r for r in results if r not in failed), *fixed]
        if any(result.fact == "explain page" for result in results):
            async for event in self._walk(ctx, recent):
                yield event
        elif any(result.fact == "explain" for result in results):
            async for event in self._explain(ctx, recent, sky):
                yield event
        elif not results and not self.spoken:
            async for event in self._say([spoken.say(self.language, "busy" if down else "help")]):
                yield event
        elif speak_after or not self.spoken:
            async for event in self._report(ctx, results):
                yield event
        elif failed:
            async for event in self._report(ctx, failed):
                yield event

    @staticmethod
    def _empty(ctx: tools.Context, splitter: ReplySplitter) -> bool:
        """True when the farmer asked for work but the reply holds none, only words saying it is done."""
        raw = splitter.actions()
        rows = raw.get("actions") if isinstance(raw, dict) else raw
        kinds = (
            {row.get("type") for row in rows if isinstance(row, dict) and row != BARE}
            if isinstance(rows, list)
            else set()
        )
        asks = heard.looks_back(ctx.said) or heard.only_asks(ctx.said) or has("not", ctx.said)
        return not ctx.step and not asks and kinds <= {"show_steps"} and any(has(w, ctx.said) for w in WORK_WORDS)

    @staticmethod
    def _dues_meant(ctx: tools.Context, replies: list[str]) -> bool:
        """ "How much is left now": money still due with somebody named here or just before."""
        said = ctx.said
        if ctx.step or not prompt.OWED.search(said) or not heard.only_asks(said) or len(said.split()) > 9:
            return False
        if (
            crops.mentioned(said)
            or any(has(word, said) for word in ("remind", "reminder", "spray", "water", "sell"))
            or instant.COUNT.search(said)
        ):
            return False
        names = [sound(due["who"]) for due in farm.dues(ctx.farm.get("kept") or [])]
        near = [sound(word) for word in " ".join([said, *replies[:1]]).split()]
        return any(name and word.startswith(name) for name in names for word in near)

    @staticmethod
    def _scheme_meant(said: str, recent: list[Doc]) -> str:
        """ "Which papers will I need": the scheme talked about last, so its real papers and steps are told."""
        if not SCHEME_ASK.search(said) or len(said.split()) > 10 or not heard.only_asks(said) or crops.mentioned(said):
            return ""
        return next((name for row in recent[:4] if (name := schemes.called(row.get("text") or ""))), "")

    @staticmethod
    def _claims(ctx: tools.Context, lines: list[str]) -> bool:
        """The reply says something was saved although it holds no action that saves."""
        return (
            not ctx.step
            and not heard.only_asks(ctx.said)
            and any(heard.CLAIM.search(line.replace("’", "'")) for line in lines)
        )

    async def _second_try(self, payload: Doc) -> ReplySplitter | None:
        note = (
            "The farmer only asks something. Everything before is already saved, so save nothing again. Use no saving action and answer from the context."
            if self.misread
            else "Your last answer had no working action. Give the action that does what the farmer asked."
        )
        again = {
            **payload,
            "messages": [*payload["messages"][:-1], {"role": "system", "content": note}, payload["messages"][-1]],
        }
        with suppress(ProviderUnavailable):
            splitter = ReplySplitter()
            splitter.feed(await self.c.groq.complete({**again, "model": self.c.settings.llm_fallback_model}))
            return splitter
        return None

    def _start(
        self, ctx: tools.Context, splitter: ReplySplitter, known: set[str]
    ) -> tuple[list[asyncio.Task[tools.Result]], bool]:
        raw = splitter.actions()
        rows = raw.get("actions") if isinstance(raw, dict) else raw
        rows = [tools.plain(row) for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []
        actions = [heard.settle(ctx.said, ctx.page, self._right_amount(ctx, row)) for row in rows if row.get("type")][
            :MAX_ACTIONS
        ]
        if heard.only_asks(ctx.said) and not ctx.step and not self.data.form:
            asked = [row for row in actions if row["type"] not in WRITES]
            # The words that came with a dropped save talk about that save, so they are not said either.
            self.misread = bool(actions) and not asked
            actions = asked
        if ctx.said.isascii() and not self.data.shown:
            # A medicine the farmer did not name is not looked up on their behalf.
            actions = [
                row
                for row in actions
                if row["type"] != "check_label"
                or str(row.get("name") or "x").split()[0].casefold() in ctx.said.casefold()
            ]
        if not ctx.step and not self.data.form and not instant.numbers(instant.clean(ctx.said)):
            # Money is never written from a sentence without an amount.
            actions = [
                row for row in actions if row["type"] not in ("add_money", "add_due", "add_harvest", "price_alert")
            ]
        actions = [
            row for row in actions
            if row["type"] != "add_task" or not instant.heard_question(str(row.get("title") or "")) or has("remind", ctx.said)
        ]  # fmt: skip
        turned = {row["type"] for row in actions} - {str(row.get("type")) for row in rows}
        kinds = {row["type"] for row in actions}
        if kinds & (SAVES | HEAD) or ctx.screen not in OVER or not scene.HOW.search(ctx.said):
            # Steps are drawn only on the voice screen, and only when the farmer asks how something is done.
            actions = [row for row in actions if row["type"] != "show_steps"]
        actions = [row for action in actions if (row := self._stay(ctx, action))]
        refused = has("not", ctx.said) and any(
            has(w, ctx.said) for w in ("sell", "remove", "listing", "move", "whatsapp")
        )
        if kinds <= {"show_steps"} and refused and not heard.looks_back(ctx.said):
            # "Do not sell my wheat" is no work, and nothing may be said to be done.
            return [asyncio.create_task(tools.run(ctx, {"type": "never_mind"}))], True
        if any(row["type"] == "change_last" for row in actions):
            last = next((card["act"]["type"] for card in ctx.past if card.get("act") and card.get("undo")), "")
            actions = [row for row in actions if row["type"] not in ("undo_last", last)]
        if any(row["type"] == "explain_card" for row in actions):
            actions = (
                [{"type": "explain_card"}] if self.data.shown else [a for a in actions if a["type"] != "explain_card"]
            )
        unique = list({repr(sorted(action.items(), key=str)): action for action in actions}.values())
        listed = any(row.get("type") == "post_listing" for row in unique)
        if has("sell", ctx.said) and not has("sold", ctx.said) and not listed:
            unique = [
                {"type": "post_listing", "kind": "sell", "item": str(a.get("crop") or "wheat"),
                 "quantity": a.get("quantity"), "unit": a.get("unit") or "quintal", "price": instant.rate(ctx.said)}
                if a.get("type") == "add_money" and a.get("kind") == "income" else a
                for a in unique
            ]  # fmt: skip
        elif has("listing", ctx.said) and not has("spent", ctx.said) and not listed:
            unique = [
                {"type": "post_listing", "kind": "rent", "item": str(a.get("note") or "Tractor"), "price": a.get("amount")}
                if a.get("type") == "add_money" else a
                for a in unique
            ]  # fmt: skip
        if not has("sold", ctx.said):
            offered = any(action.get("type") == "post_listing" for action in unique)
            unique = [a for a in unique if not (offered and a.get("type") == "add_money" and a.get("kind") == "income")]
        unique = [
            a
            for a in unique
            if not self._again(ctx.said, a) and not (ctx.step and a.get("type") in SAVES | {"post_listing"})
        ]
        unique = [a for a in unique if a != BARE]
        if any(a.get("type") in SAVES | {"post_listing"} for a in unique):
            unique = [a for a in unique if a.get("type") != "use_screen"]
        if has("sell", ctx.said) and has("where", ctx.said):
            unique = [
                {"type": "sell_advice", "crop": crops.resolve(str(a.get("item"))), "quantity": a.get("quantity")}
                if a["type"] == "post_listing" and crops.resolve(str(a.get("item"))) else a
                for a in unique
            ]  # fmt: skip
        if "bill" in (ctx.page, ctx.screen) and not re.search(
            r"account|khata|खात|खाता|খাত|கணக்கு|ఖాతా|ಖಾತೆ|അക്കൗണ്ട്|ખાત|ਖਾਤ|ଖାତା", ctx.said, re.I
        ):
            unique = [life.slip(ctx.said, a) if a.get("type") == "add_money" else a for a in unique]
        names = {action.get("type") for action in unique}
        if has("sell", ctx.said) and has("ask", ctx.said) and not instant.numbers(instant.clean(ctx.said)):
            unique = [
                {"type": "sell_advice", "crop": a.get("crop")} if a.get("type") == "show_price" else a for a in unique
            ]
            names = {action.get("type") for action in unique}
        forced = [action for action in instant.rescue(ctx.said) if action["type"] in FORCED]
        if instant.REFERS.search(ctx.said) and not crops.mentioned(ctx.said) or instant.PAST.search(ctx.said):
            forced = []
        if names & {"post_listing", "add_money", "price_alert", "remove", "whatsapp"}:
            forced = [action for action in forced if action["type"] != "show_price"]
        unique = [*unique, *(action for action in forced if action["type"] not in names)]
        if (
            has("sick", ctx.said)
            and (crops.mentioned(ctx.said) or ctx.main_crop and not heard.only_asks(ctx.said))
            and not names
            & {
                "open_camera",
                "remove",
                "change_last",
                "protect_crop",
                "claim_reported",
                "disease_near",
                "check_label",
                "report_loss",
            }
        ):
            seen = next(
                (a for a in unique if a["type"] == "check_symptoms"), {"type": "check_symptoms", "problem": ctx.said}
            )
            unique = [*(a for a in unique if a["type"] in SAVES), seen]
            names = {a["type"] for a in unique}
        need = any(action.get("type") in tools.LOOKUPS | TOLD and action.get("type") not in known for action in unique)
        need = need or (len(names) > 0 and len(unique) > 1 and names <= SAVES) or bool(names & (SPOKEN_BACK | turned))
        first: list[asyncio.Task[tools.Result]] = []

        async def then(action: Doc, before: list[asyncio.Task[tools.Result]]) -> tools.Result:
            """Removals and corrections come first, one after the other, so a new record is never the one removed."""
            if before:
                await asyncio.wait(before)
            return await tools.run(ctx, action)

        for action in sorted((a for a in unique if a.get("type") in HEAD), key=lambda a: a["type"] != "update_profile"):
            first.append(asyncio.create_task(then(action, first[:])))

        async def share(action: Doc) -> tools.Result:
            """A message about prices or weather carries what was looked up, not what the model remembers."""
            await asyncio.gather(*lookups)
            told = [line for card in ctx.cards for line in spoken.lines(card, self.language)]
            return await tools.run(ctx, {**action, "text": " ".join(told)} if told else action)

        sends = [a for a in unique if a.get("type") == "whatsapp"]
        if not sends and has("whatsapp", ctx.said) and any(a.get("type") in tools.LOOKUPS for a in unique):
            sends = [{"type": "whatsapp", "text": ""}]
        others = [a for a in unique if a.get("type") not in HEAD | {"whatsapp"}]
        lookups = [asyncio.create_task(then(action, first)) for action in others]
        rest = [*lookups, *(asyncio.create_task(share(action)) for action in sends)]
        return [*first, *rest], need

    @staticmethod
    def _right_amount(ctx: tools.Context, action: Doc) -> Doc:
        """The rupees that were spoken win over the ones the model wrote."""
        if action.get("type") != "add_money":
            return action
        text = instant.clean(ctx.said)
        if action.get("day") and instant.several(text):
            # In "bought diesel for 800 and remind me on Friday" the Friday is not the day of the diesel.
            own = [
                part
                for part in instant.CLAUSE.split(text)
                if part and any(v == action.get("amount") for v, *_ in instant.numbers(part))
            ]
            if own and not any(instant.dated_in(part) for part in own):
                action = {key: value for key, value in action.items() if key != "day"}
        entry = instant.money(text)
        if entry and entry["kind"] == action.get("kind"):
            return {**action, "amount": entry["amount"], **({"note": entry["note"]} if entry.get("note") else {})}
        told = [value for value, *_ in instant.numbers(text)]
        try:
            amount = float(action.get("amount") or 0)
        except (TypeError, ValueError):
            return action
        if len(told) == 2 and amount == told[0] * told[1] and max(told) >= 1000 and not has("each", ctx.said):
            return {**action, "amount": max(told)}
        near = next((v for v in told if amount and v != amount and v / amount in (10, 100, 1000, 0.1, 0.01)), None)
        near = near or (told[0] if len(told) == 1 and told[0] >= 10 else None)
        return {**action, "amount": near} if near and amount not in told else action

    def _again(self, said: str, action: Doc) -> bool:
        """True when the model redoes work from an earlier message that this message does not mention."""
        if action.get("type") in REPEATABLE:
            return False
        parts = [f"{value:g}" if isinstance(value, float | int) else str(value) for key, value in sorted(action.items())
                 if key not in ("type", "day", "time", "note", "category", "kind")]  # fmt: skip
        mark = [str(action.get("type")), *parts]
        words = re.findall(r"\w{4,}|\d+", " ".join(parts).lower())
        if mark in self.done_before and not any(word in said.lower().replace(",", "") for word in words):
            return True
        self.did.append(mark)
        return False

    async def _after(
        self, ctx: tools.Context, facts: list[str], plain: list[str] | None = None
    ) -> AsyncIterator[Event]:
        model = self.c.settings.llm_model
        payload = {
            "model": model, "messages": prompt.after_tools(ctx, facts, self.openings), "temperature": 0.8,
            "max_completion_tokens": 500, **prompt.model_options(model),
        }  # fmt: skip
        buffer, wrong = SentenceBuffer(), False
        known = numbers(" ".join([*facts, *(plain or []), ctx.said]))
        self.known |= known
        begun = len(self.spoken)
        stream = self._worded(payload)
        try:
            async with asyncio.timeout(WORDING_LIMIT):
                async for delta in stream:
                    for line in buffer.feed(delta):
                        wrong = wrong or not true_to(line, known)
                        if wrong:
                            break
                        async for event in self._say([line]):
                            yield event
                    if wrong:
                        break
        except (ProviderUnavailable, TimeoutError):
            wrong = True
        rest = [] if wrong else buffer.flush()
        if not wrong and all(true_to(line, known) for line in rest):
            async for event in self._say(rest):
                yield event
        if len(self.spoken) == begun:
            async for event in self._say(
                plain or (facts if self.language.startswith("en") else [spoken.say(self.language, "busy")])
            ):
                yield event

    async def _worded(self, payload: Doc) -> AsyncIterator[str]:
        """The Indian-language model writes replies, which also keeps Groq's daily quota for deciding."""
        if self.c.writer.configured:
            started = False
            try:
                async for delta in self.c.writer.stream(payload):
                    started = True
                    yield delta
                return
            except ProviderUnavailable:
                if started:
                    raise
        async for delta in self.c.groq.quick(payload, WORDING_PATIENCE):
            yield delta

    # ---- output

    def _shown(self, result: tools.Result) -> list[Event]:
        events: list[Event] = []
        self.pictured = self.pictured or bool(result.card or result.ui)
        if result.card:
            events.append({"type": "card", "card": result.card})
        if result.ui:
            events.append({"type": "ui", "action": result.ui})
        return events

    async def _say(self, lines: list[str], part: int = 0) -> AsyncIterator[Event]:
        for line in lines:
            clean = JUNK.sub("", line).translate(instant.DIGITS).strip()
            if not clean or LOST.search(clean) or self._made_up_dose(clean):
                continue
            self._mark("words")
            index = len(self.spoken)
            self.spoken.append(clean)
            yield {"type": "text", "index": index, "text": clean, **({"part": part} if part else {})}
            if self.data.speak and self.c.tts.configured:
                self.voices.append(asyncio.create_task(self.c.tts.speak(clean, self.language)))
        while self.sent < len(self.voices) and self.voices[self.sent].done():
            yield self._audio()

    def _made_up_dose(self, line: str) -> bool:
        """Medicine amounts are only said when they come from the app's own data."""
        return any(not numbers(found[0]) <= self.known for found in DOSE.finditer(line))

    async def _drain(self) -> AsyncIterator[Event]:
        while self.sent < len(self.voices):
            await asyncio.wait([self.voices[self.sent]])
            yield self._audio()

    def _audio(self) -> Event:
        job = self.voices[self.sent]
        audio = job.result() if not job.cancelled() and job.exception() is None else None
        self._mark("voice")
        event = {"type": "audio", "index": self.sent, "audio": base64.b64encode(audio).decode() if audio else None}
        self.sent += 1
        return event

    # ---- memory

    async def _keep(self, text: str, recent: list[Doc]) -> None:
        store, uid = self.c.store, self.user["id"]
        for role, line in (("user", "" if self.data.step else text), ("assistant", " ".join(self.spoken))):
            if line:
                row = {"id": new_id("msg"), "user_id": uid, "role": role, "text": line, "ts": time.time()}
                if self.data.screen == "call":
                    row["via"] = "call"
                await store.put("messages", {**row, "did": [json.dumps(d) for d in self.did]} if self.did else row)
        talks = int(self.user.get("talks") or 0) + 1
        fresh = await store.get("users", uid) or self.user
        fresh["talks"] = talks
        if talks % 6 == 0 and recent and self.data.screen != "call":
            with suppress(ProviderUnavailable, ProviderNotConfigured):
                fresh["summary"] = await self._compact(fresh.get("summary") or "", recent)
        await store.put("users", fresh)

    async def _compact(self, before: str, recent: list[Doc]) -> str:
        """Fold older talk into a short running summary so the prompt stays small."""
        talk = "\n".join(f"{row['role']}: {row['text'][:300]}" for row in reversed(recent))
        model = self.c.settings.llm_model
        ask = (
            "Update this short memory of a farmer. Keep lasting facts, plans, problems and open questions; drop small talk "
            f"and prices. English, at most 70 words, no heading.\nMemory: {before or 'none'}\nNew talk:\n{talk}"
        )
        payload = {
            "model": model, "messages": [{"role": "user", "content": ask}], "temperature": 0.1,
            "max_completion_tokens": 400, **prompt.model_options(model),
        }  # fmt: skip
        return (await self.c.groq.complete(payload)).strip()[:700] or before

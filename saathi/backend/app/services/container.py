from dataclasses import dataclass

from app.config import Settings
from app.providers.gemini import Gemini
from app.providers.groq import Groq
from app.providers.sarvam import Sarvam
from app.providers.sarvam_chat import SarvamChat
from app.services.market import Market
from app.services.price_days import PriceDays
from app.store import DocumentStore, build_store
from app.voice.stt import SpeechToText
from app.voice.tts import TextToSpeech


@dataclass
class Container:
    settings: Settings
    store: DocumentStore
    groq: Groq
    writer: SarvamChat
    stt: SpeechToText
    tts: TextToSpeech
    market: Market


def build_container(settings: Settings, store: DocumentStore | None = None) -> Container:
    spare = Gemini(settings.gemini_api_key, settings.gemini_model)
    writer = SarvamChat(settings.sarvam_api_key, settings.writer_model)
    groq = Groq(settings.groq_keys, fallback_model=settings.llm_fallback_model, spares=[spare, writer])
    sarvam = Sarvam(settings.sarvam_api_key, settings.stt_model, settings.tts_model, settings.tts_speaker)
    days = PriceDays(settings.price_bucket) if settings.price_bucket else None
    return Container(
        settings=settings,
        store=store or build_store(settings),
        groq=groq,
        writer=writer,
        stt=SpeechToText(sarvam, groq, settings.whisper_model),
        tts=TextToSpeech(sarvam),
        market=Market(settings.datagov_api_key, days=days),
    )

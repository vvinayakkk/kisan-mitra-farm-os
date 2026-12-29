from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


def _split(value: str) -> list[str]:
    return [part.strip() for part in value.split(",") if part.strip()]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    app_env: str = "local"
    groq_api_keys: str = ""
    gemini_api_key: str = ""
    writer_model: str = "sarvam-105b"
    gemini_model: str = "gemini-2.5-flash"
    live_model: str = "gemini-4-live"
    sarvam_api_key: str = ""
    datagov_api_key: str = ""
    llm_model: str = "openai/gpt-oss-120b"
    llm_fallback_model: str = "openai/gpt-oss-20b"
    vision_model: str = "qwen/qwen3.8-27b"
    stt_model: str = "saaras:v3"
    whisper_model: str = "whisper-large-v3-turbo"
    tts_model: str = "bulbul:v3"
    tts_speaker: str = ""
    session_secret: str = "local-dev-only-session-secret-change-me"
    firebase_project_id: str = ""
    firebase_api_key: str = ""
    firebase_auth_domain: str = ""
    firebase_app_id: str = ""
    demo_login: bool = True
    demo_otp: str = "123456"
    demo_phones: str = ""
    store_backend: str = "sqlite"
    sqlite_path: str = "data/kisanmitra.db"
    cors_origins: str = ""
    static_dir: str = "static"
    apk_manifest_url: str = ""
    live_prices: bool = True
    price_bucket: str = ""
    scheduler_token: str = ""
    push_enabled: bool = False

    @property
    def groq_keys(self) -> list[str]:
        return _split(self.groq_api_keys)

    @property
    def demo_numbers(self) -> set[str]:
        return set(_split(self.demo_phones))

    @property
    def firebase_enabled(self) -> bool:
        return all((self.firebase_project_id, self.firebase_api_key, self.firebase_auth_domain, self.firebase_app_id))


@lru_cache
def get_settings() -> Settings:
    return Settings()

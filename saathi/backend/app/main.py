import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, ORJSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.api import routes_app, routes_auth, routes_farm, routes_life, routes_market, routes_voice
from app.config import Settings, get_settings
from app.core import http
from app.services.container import Container, build_container

log = logging.getLogger("kisanmitra")
WARM_URLS = ("https://api.groq.com/openai/v1/models", "https://api.sarvam.ai/", "https://api.open-meteo.com/")
REFRESH_EVERY = 900


async def _background(state: Container) -> None:
    for url in WARM_URLS:
        with suppress(Exception):
            await http.client().head(url, timeout=3.0)
    while state.settings.live_prices and (state.settings.datagov_api_key or state.settings.price_bucket):
        try:
            await state.market.refresh()
        except Exception as error:
            log.warning("price refresh failed: %s", type(error).__name__)
        await asyncio.sleep(REFRESH_EVERY)


def create_app(settings: Settings | None = None, container: Container | None = None) -> FastAPI:
    settings = settings or get_settings()
    state = container or build_container(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        await state.store.open()
        job = asyncio.create_task(_background(state))
        log.info("store=%s groq_keys=%d voice=%s", settings.store_backend, len(state.groq.pool), state.tts.configured)
        yield
        job.cancel()
        await state.store.close()
        await http.close()

    app = FastAPI(title="Kisan Mitra", version="1.0.0", default_response_class=ORJSONResponse, lifespan=lifespan)
    app.state.container = state
    app.add_middleware(GZipMiddleware, minimum_size=2000)
    origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
    app.add_middleware(
        CORSMiddleware, allow_origins=["https://localhost", *origins], allow_methods=["*"], allow_headers=["*"]
    )
    for module in (routes_auth, routes_voice, routes_market, routes_app, routes_life, routes_farm):
        app.include_router(module.router)

    @app.get("/v1/health")
    async def health() -> dict[str, object]:
        return {
            "status": "ok", "store": settings.store_backend, "groq_keys_healthy": state.groq.pool.healthy(),
            "prices": state.market.freshness(),
        }  # fmt: skip

    _mount_spa(app, Path(settings.static_dir))
    return app


def _mount_spa(app: FastAPI, root: Path) -> None:
    index = root / "index.html"

    @app.get("/", include_in_schema=False)
    async def home() -> RedirectResponse:
        return RedirectResponse("/app/")

    if not index.exists():
        return
    app.mount("/app/assets", StaticFiles(directory=root / "assets"), name="app-assets")
    base = root.resolve()
    files = {str(path.relative_to(base)) for path in base.rglob("*") if path.is_file()}

    @app.get("/app", include_in_schema=False)
    async def app_root() -> RedirectResponse:
        return RedirectResponse("/app/")

    @app.get("/app/{path:path}", include_in_schema=False)
    async def spa(path: str) -> FileResponse:
        if path in files and path != "index.html":
            return FileResponse(base / path, headers={"Cache-Control": "public, max-age=604800"})
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


app = create_app()

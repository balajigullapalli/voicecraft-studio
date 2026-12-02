"""VoiceCraft Studio – local FastAPI server.

Serves the REST API under /api and, when it has been built, the website
(frontend/dist) at /, so one local process is all you need.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.config import settings
from app.jobs.manager import JobManager
from app.providers.factory import get_provider, list_providers

log = logging.getLogger("voicecraft")


async def _cleanup_loop(jobs: JobManager) -> None:
    while True:
        await asyncio.sleep(settings.cleanup_interval_minutes * 60)
        removed = jobs.cleanup(settings.audio_ttl_hours)
        if removed:
            log.info("Removed %s old voiceovers", removed)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    app.state.jobs = JobManager(get_provider)
    app.state.jobs.start()
    app.state.jobs.cleanup(settings.audio_ttl_hours)
    if settings.preload_models:
        for provider in list_providers():
            with contextlib.suppress(Exception):
                await asyncio.to_thread(provider.ensure_loaded)
    task = asyncio.create_task(_cleanup_loop(app.state.jobs))
    yield
    task.cancel()


app = FastAPI(title="VoiceCraft Studio API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(p) for p in first.get("loc", [])[1:])
    msg = str(first.get("msg", "Invalid request")).removeprefix("Value error, ")
    return JSONResponse(status_code=422, content={"detail": f"{msg}" + (f" ({field})" if field else "")})


app.include_router(router)

dist = settings.frontend_dist
if (dist / "index.html").exists():
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        candidate = (dist / path).resolve()
        if path and candidate.is_file() and dist in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(dist / "index.html")
else:

    @app.get("/", include_in_schema=False)
    async def no_frontend():
        return JSONResponse(
            {"message": "VoiceCraft API is running. The website has not been built yet: run setup.bat."}
        )

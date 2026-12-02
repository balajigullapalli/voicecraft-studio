"""REST API. All errors come back as {"detail": "<plain-English message>"}."""
from __future__ import annotations

import hashlib
import json
import shutil
from dataclasses import asdict

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response

from app import hardware
from app.audio import processing as ap
from app.config import settings
from app.jobs.manager import GenerationConfig, JobManager
from app.models_registry import downloads_for, is_downloaded
from app.providers.base import ProviderUnavailable, SynthesisOptions
from app.providers.factory import get_provider, language_matrix, list_providers
from app.schemas import DetectRequest, GenerateRequest, PrepareRequest, PreviewRequest, ResumeRequest
from app.text.detect import detect_language
from app.text.prepare import count_words, prepare_script

router = APIRouter(prefix="/api")


def manager(request: Request) -> JobManager:
    return request.app.state.jobs


def _provider_or_404(provider_id: str):
    try:
        return get_provider(provider_id)
    except KeyError as exc:
        raise HTTPException(404, str(exc).strip("'\"")) from exc


def _provider_summary(p) -> dict:
    info = p.describe()
    device = getattr(p, "device", "cpu")
    info["device"] = device
    info["speed"] = hardware.speed_report(p.id, device)
    info["models"] = [
        {**asdict(d), "downloaded": is_downloaded(d.repo_id)} for d in downloads_for(p.id)
    ]
    return info


@router.get("/health")
def health():
    return {
        "status": "ok",
        "ffmpeg": shutil.which(settings.ffmpeg_binary) is not None,
        "providers": {p.id: p.get_generation_status()["status"] for p in list_providers()},
    }


@router.post("/admin/shutdown", include_in_schema=False)
def shutdown(request: Request):
    """Graceful stop for stop.bat. Only accepted from this computer."""
    host = request.client.host if request.client else ""
    if host not in {"127.0.0.1", "::1", "localhost"}:
        raise HTTPException(403, "Shutdown is only allowed from this computer.")
    server = getattr(request.app.state, "server", None)
    if server is None:
        raise HTTPException(409, "This server was not started by start.bat; stop it from its own window.")
    server.should_exit = True
    return {"status": "stopping"}


@router.get("/system")
def system():
    return {
        "hardware": hardware.detect(),
        "providers": [_provider_summary(p) for p in list_providers()],
        "default_provider": settings.default_provider,
        "models_dir": str(settings.models_dir),
        "offline_ready": all(not p.describe()["install_hint"] for p in list_providers()),
    }


@router.get("/tts/languages")
def languages():
    return {"languages": language_matrix()}


@router.get("/tts/voices")
def voices(provider: str | None = None, language: str | None = None):
    providers = [_provider_or_404(provider)] if provider else list_providers()
    return {
        "providers": [
            {**_provider_summary(p), "voices": [v.to_dict() for v in p.get_available_voices(language)]}
            for p in providers
        ]
    }


@router.post("/tts/detect-language")
def detect(body: DetectRequest):
    return detect_language(body.text)


@router.post("/tts/prepare")
def prepare(body: PrepareRequest):
    prepared = prepare_script(
        body.script, body.language, body.mode, body.chunk_chars or settings.default_chunk_chars,
        [p.model_dump() for p in body.pronunciations], body.skip_bracketed,
    )
    data = prepared.to_dict()
    data["words"] = count_words(prepared.text)
    return data


@router.post("/tts/preview")
async def preview(body: PreviewRequest):
    provider = _provider_or_404(body.provider)
    options = SynthesisOptions(
        language=body.language, voice=body.voice, speed=body.speed, emotion=body.emotion,
        intensity=body.intensity, narration_style=body.narration_style, seed=1234,
    )
    try:
        provider.validate(options)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    key = hashlib.sha256(json.dumps([body.model_dump(), provider.id], sort_keys=True).encode()).hexdigest()[:20]
    cache = settings.data_dir / "previews" / f"{key}.mp3"
    if not cache.exists():
        try:
            audio, sr = await run_in_threadpool(provider.generate_preview, options, body.text)
        except ProviderUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(500, f"The preview could not be generated: {exc}") from exc
        tmp = cache.with_suffix(".wav")
        ap.write_wav(tmp, ap.clean_section(audio, sr), sr)
        try:
            await run_in_threadpool(ap.export_audio, tmp, cache, "mp3", 192, 44100, False)
        except ap.AudioError as exc:
            raise HTTPException(500, str(exc)) from exc
        finally:
            tmp.unlink(missing_ok=True)
    return FileResponse(cache, media_type="audio/mpeg", headers={"Cache-Control": "max-age=86400"})


@router.post("/tts/generate", status_code=202)
def generate(body: GenerateRequest, request: Request):
    provider = _provider_or_404(body.provider)
    ok, reason = provider.is_installed()
    if not ok:
        raise HTTPException(503, reason)
    data = body.model_dump()
    data["pronunciations"] = [p.model_dump() for p in body.pronunciations]
    try:
        job = manager(request).submit(GenerationConfig(**data))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return job.to_public()


@router.get("/tts/jobs")
def list_jobs(request: Request):
    return {"jobs": [j.to_public() for j in manager(request).list()]}


def _job_or_404(request: Request, job_id: str):
    job = manager(request).get(job_id)
    if not job:
        raise HTTPException(404, "This voiceover was not found. It may have been deleted or cleaned up.")
    return job


@router.get("/tts/jobs/{job_id}")
def get_job(job_id: str, request: Request):
    return _job_or_404(request, job_id).to_public()


@router.get("/tts/jobs/{job_id}/audio")
def job_audio(job_id: str, request: Request, format: str = Query("mp3", pattern="^(mp3|wav)$"), download: bool = False):
    job = _job_or_404(request, job_id)
    if job.status != "completed":
        raise HTTPException(409, "This voiceover is not finished yet.")
    path = manager(request).output_path(job, format)
    if not path or not path.exists():
        raise HTTPException(404, f"No {format.upper()} file was made for this voiceover. Regenerate it with that format selected.")
    media = "audio/mpeg" if format == "mp3" else "audio/wav"
    return FileResponse(path, media_type=media, filename=path.name if download else None)


@router.get("/tts/jobs/{job_id}/sections/{index}/audio")
def section_audio(job_id: str, index: int, request: Request):
    job = _job_or_404(request, job_id)
    path = manager(request).section_path(job, index)
    if index >= len(job.sections) or not path.exists():
        raise HTTPException(404, "This section has no audio yet.")
    return FileResponse(path, media_type="audio/wav")


@router.post("/tts/jobs/{job_id}/cancel")
def cancel_job(job_id: str, request: Request):
    _job_or_404(request, job_id)
    return manager(request).cancel(job_id).to_public()


@router.post("/tts/jobs/{job_id}/resume")
def resume_job(job_id: str, body: ResumeRequest, request: Request):
    _job_or_404(request, job_id)
    try:
        return manager(request).resume(job_id, body.section, body.new_seed).to_public()
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


@router.delete("/tts/jobs/{job_id}", status_code=204)
def delete_job(job_id: str, request: Request):
    _job_or_404(request, job_id)
    manager(request).delete(job_id)
    return Response(status_code=204)

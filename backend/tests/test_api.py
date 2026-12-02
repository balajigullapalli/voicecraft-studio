"""HTTP API tests (run in CI and locally after setup; need fastapi + httpx)."""
import os
import shutil
import tempfile
import time

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

os.environ.setdefault("VOICECRAFT_DATA_DIR", tempfile.mkdtemp(prefix="voicecraft-test-"))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.providers.factory import register_provider  # noqa: E402
from tests.conftest import ToneProvider  # noqa: E402

register_provider(ToneProvider())
HAS_FFMPEG = shutil.which("ffmpeg") is not None


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_languages_are_honest(client):
    langs = {row["code"]: row for row in client.get("/api/tts/languages").json()["languages"]}
    assert langs["te-IN"]["providers"] == [] and langs["te-IN"]["note"]
    assert "kokoro" in langs["hi-IN"]["providers"] and "qwen3" not in langs["hi-IN"]["providers"]
    assert "qwen3" in langs["ko-KR"]["providers"] and "kokoro" not in langs["ko-KR"]["providers"]


def test_voices_and_capabilities(client):
    data = client.get("/api/tts/voices", params={"provider": "kokoro"}).json()["providers"][0]
    assert data["capabilities"]["pitch"] is False
    assert any(v["id"] == "af_heart" for v in data["voices"])


def test_empty_script_rejected(client):
    r = client.post("/api/tts/generate", json={"script": "  ", "language": "en-US", "provider": "test-tone", "voice": "tone_f"})
    assert r.status_code == 422 and "paste a script" in r.json()["detail"]


def test_unsupported_language_rejected(client):
    r = client.post("/api/tts/generate", json={"script": "Hi.", "language": "te-IN", "provider": "test-tone", "voice": "tone_f"})
    assert r.status_code == 422 and "does not support" in r.json()["detail"]


def test_unknown_provider(client):
    r = client.post("/api/tts/generate", json={"script": "Hi.", "language": "en-US", "provider": "nope", "voice": "x"})
    assert r.status_code == 404


def test_prepare_returns_changes(client):
    r = client.post("/api/tts/prepare", json={"script": "Up 50% on 2026-12-03", "language": "en-US", "mode": "natural"})
    body = r.json()
    assert r.status_code == 200 and "50 percent" in body["text"] and body["changes"]


@pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")
def test_generate_poll_download_delete(client):
    r = client.post("/api/tts/generate", json={
        "script": "First paragraph here.\n\nSecond paragraph here.", "language": "en-US",
        "provider": "test-tone", "voice": "tone_f", "output_format": "both",
    })
    assert r.status_code == 202, r.text
    job_id = r.json()["id"]
    for _ in range(200):
        job = client.get(f"/api/tts/jobs/{job_id}").json()
        if job["status"] in {"completed", "failed"}:
            break
        time.sleep(0.05)
    assert job["status"] == "completed", job["error"]
    mp3 = client.get(f"/api/tts/jobs/{job_id}/audio", params={"format": "mp3", "download": True})
    assert mp3.status_code == 200 and mp3.headers["content-type"] == "audio/mpeg" and len(mp3.content) > 1000
    assert "YouTube_Voiceover_" in mp3.headers["content-disposition"]
    assert client.get(f"/api/tts/jobs/{job_id}/sections/0/audio").status_code == 200
    assert client.delete(f"/api/tts/jobs/{job_id}").status_code == 204
    assert client.get(f"/api/tts/jobs/{job_id}").status_code == 404

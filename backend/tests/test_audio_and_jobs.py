import json
import shutil
import subprocess
import time

import numpy as np
import pytest

from app.audio import processing as ap
from app.jobs.manager import GenerationConfig, JobManager
from tests.conftest import ToneProvider

HAS_FFMPEG = shutil.which("ffmpeg") is not None


def wait(manager, job_id, timeout=60):
    end = time.time() + timeout
    while time.time() < end:
        job = manager.get(job_id)
        if job.status in {"completed", "failed", "cancelled"}:
            return job
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def test_trim_and_fade():
    sr = 24000
    audio = np.concatenate([np.zeros(sr), 0.5 * np.ones(sr // 2), np.zeros(sr)]).astype(np.float32)
    out = ap.clean_section(audio, sr)
    assert 0.5 * sr < out.size < 0.75 * sr
    assert abs(out[0]) < 1e-3 and abs(out[-1]) < 1e-3


def test_assemble_order_pauses_and_no_clipping():
    sr = 1000
    a, b = np.full(100, 1.5, np.float32), np.full(50, -0.2, np.float32)
    out = ap.assemble([(a, 0.5), (b, 0.75)], sr)
    lead = int(sr * 0.15)
    assert out.size == lead + 100 + 500 + 50 + int(sr * 0.3)
    assert np.max(np.abs(out)) <= 0.98 + 1e-6
    assert out[lead] > 0 and out[lead + 100 + 500] < 0  # order preserved


def test_pause_presets():
    assert ap.pause_after(True, True, "long") > ap.pause_after(True, False, "long") > ap.pause_after(False, False, "long")
    assert ap.pause_after(True, True, "short") < ap.pause_after(True, True, "natural")


@pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")
def test_export_mp3_and_wav_are_real_audio(tmp_path):
    sr = 24000
    t = np.arange(sr * 3) / sr
    ap.write_wav(tmp_path / "m.wav", (0.2 * np.sin(2 * np.pi * 300 * t)).astype(np.float32), sr)
    mp3 = ap.export_audio(tmp_path / "m.wav", tmp_path / "o.mp3", "mp3", 192, loudness_normalize=True)
    wav = ap.export_audio(tmp_path / "m.wav", tmp_path / "o.wav", "wav", loudness_normalize=False)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,bit_rate",
         "-show_entries", "format=duration", "-of", "json", str(mp3)],
        capture_output=True, text=True, check=True,
    )
    info = json.loads(probe.stdout)
    assert info["streams"][0]["codec_name"] == "mp3"
    assert info["streams"][0]["sample_rate"] == "44100"
    assert abs(float(info["format"]["duration"]) - 3.0) < 0.1
    assert wav.read_bytes()[:4] == b"RIFF"


def _config(**kw):
    base = dict(script="Hello there. " * 3, language="en-US", provider="test-tone", voice="tone_f",
                chunk_chars=120, output_format="mp3", loudness_normalize=False)
    base.update(kw)
    return GenerationConfig(**base)


@pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")
def test_long_script_job_completes_in_order(tmp_path):
    provider = ToneProvider()
    manager = JobManager(lambda _id: provider, root=tmp_path)
    script = "\n\n".join(" ".join(f"Paragraph {p} sentence {s} is here." for s in range(6)) for p in range(25))
    job = manager.submit(_config(script=script, output_format="both", loudness_normalize=True))
    job = wait(manager, job.id)
    assert job.status == "completed", job.error
    assert job.progress()["percent"] == 100
    assert len(job.sections) == len(provider.calls) > 25
    assert " ".join(provider.calls) == " ".join(s.text for s in job.sections)
    assert provider.calls[0].startswith("Paragraph 0") and provider.calls[-1].startswith("Paragraph 24")
    assert set(job.outputs) == {"mp3", "wav"}
    assert manager.output_path(job, "mp3").read_bytes()[:3] in (b"ID3", b"\xff\xfb")
    assert job.filename_base.startswith("YouTube_Voiceover_English_US_Female_")
    assert manager.section_path(job, 0).exists()


@pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")
def test_failed_chunk_retries_then_resume(tmp_path):
    provider = ToneProvider(fail_on={2}, fail_times=3)  # fails 3 times: beyond 2 retries
    manager = JobManager(lambda _id: provider, root=tmp_path)
    job = manager.submit(_config(script="Part one is fine. Part FAIL2 breaks. Part three.", chunk_chars=80))
    job = wait(manager, job.id)
    assert job.status == "failed" and job.resumable
    assert "Section" in job.error
    done_before = [s.index for s in job.sections if s.status == "done"]
    calls_before = len(provider.calls)
    job = wait(manager, manager.resume(job.id).id)
    assert job.status == "completed", job.error
    # finished sections were not regenerated
    regenerated = provider.calls[calls_before:]
    assert all("FAIL2" in c or c not in [job.sections[i].text for i in done_before] for c in regenerated)


@pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")
def test_transient_failure_is_retried(tmp_path):
    provider = ToneProvider(fail_on={1}, fail_times=1)
    manager = JobManager(lambda _id: provider, root=tmp_path)
    job = wait(manager, manager.submit(_config(script="This FAIL1 recovers.")).id)
    assert job.status == "completed"
    assert job.sections[0].attempts == 2


def test_validation_rejects_unsupported_language_and_empty(tmp_path):
    manager = JobManager(lambda _id: ToneProvider(), root=tmp_path)
    with pytest.raises(ValueError, match="does not support"):
        manager.submit(_config(language="te-IN"))
    with pytest.raises(ValueError, match="empty"):
        manager.submit(_config(script="   "))
    with pytest.raises(ValueError, match="not available"):
        manager.submit(_config(voice="nope"))


@pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")
def test_cancel_and_restart_recovery(tmp_path):
    provider = ToneProvider()
    original = provider._synthesize

    def slow(text, options):
        time.sleep(0.05)
        return original(text, options)

    provider._synthesize = slow
    manager = JobManager(lambda _id: provider, root=tmp_path)
    script = " ".join(f"Sentence {i} is here." for i in range(200))
    job = manager.submit(_config(script=script, chunk_chars=80))
    time.sleep(0.4)
    manager.cancel(job.id)
    job = wait(manager, job.id)
    assert job.status == "cancelled"
    assert 0 < sum(s.status == "done" for s in job.sections) < len(job.sections)
    # A fresh manager (app restart) still knows the job and can resume it.
    reloaded = JobManager(lambda _id: provider, root=tmp_path)
    assert reloaded.get(job.id).status == "cancelled"
    provider._synthesize = original
    done = wait(reloaded, reloaded.resume(job.id).id)
    assert done.status == "completed"

import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatClock } from "../lib/format";

const BARS = 160;

/** Reads the real audio file and draws its waveform (no fake shapes). */
function useWaveform(src: string) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    setPeaks(null);
    (async () => {
      try {
        const buf = await (await fetch(src)).arrayBuffer();
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const audio = await ctx.decodeAudioData(buf);
        void ctx.close();
        const data = audio.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / BARS));
        const out: number[] = [];
        for (let i = 0; i < BARS; i++) {
          let max = 0;
          for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 8) max = Math.max(max, Math.abs(data[j]));
          out.push(max);
        }
        const top = Math.max(...out, 0.001);
        if (!cancelled) setPeaks(out.map((p) => Math.max(0.04, p / top)));
      } catch {
        if (!cancelled) setPeaks([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src]);
  return peaks;
}

export function AudioPlayer({ src, title }: { src: string; title: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const peaks = useWaveform(src);

  useEffect(() => {
    setPlaying(false);
    setTime(0);
  }, [src]);

  useEffect(() => {
    if (audio.current) {
      audio.current.volume = volume;
      audio.current.muted = muted;
      audio.current.playbackRate = rate;
    }
  }, [volume, muted, rate]);

  const toggle = useCallback(async () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        /* user gesture required; ignore */
      }
    } else el.pause();
  }, []);

  const seek = (fraction: number) => {
    const el = audio.current;
    if (el && duration) el.currentTime = Math.min(duration, Math.max(0, fraction * duration));
  };

  const progress = duration ? time / duration : 0;

  return (
    <div className="rounded-3xl bg-gradient-to-br from-violet-600 via-indigo-600 to-sky-600 p-5 text-white shadow-lift sm:p-6">
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
      />
      <div className="flex items-center gap-4">
        <button
          onClick={toggle}
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-violet-700 shadow-lg transition hover:scale-105"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause size={24} /> : <Play size={24} className="ml-1" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{title}</p>
          <p className="text-sm tabular-nums text-white/75">
            {formatClock(time)} / {formatClock(duration)}
          </p>
        </div>
        <button
          className="grid h-10 w-10 place-items-center rounded-xl text-white/80 hover:bg-white/15"
          aria-label="Restart"
          onClick={() => {
            seek(0);
            void audio.current?.play();
          }}
        >
          <RotateCcw size={18} />
        </button>
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${formatClock(time)} of ${formatClock(duration)}`}
        className="relative mt-5 flex h-16 cursor-pointer items-center gap-[2px]"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          seek((e.clientX - r.left) / r.width);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") seek((time + 5) / duration);
          if (e.key === "ArrowLeft") seek((time - 5) / duration);
          if (e.key === " ") {
            e.preventDefault();
            void toggle();
          }
        }}
      >
        {(peaks && peaks.length ? peaks : Array.from({ length: BARS }, () => 0.08)).map((p, i) => (
          <span
            key={i}
            className={i / BARS <= progress ? "bg-white" : "bg-white/35"}
            style={{ height: `${Math.round(p * 100)}%`, flex: 1, borderRadius: 2, minWidth: 1 }}
          />
        ))}
        {!peaks && <span className="absolute inset-0 grid place-items-center text-xs text-white/70">Reading waveform…</span>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
        <div className="flex items-center gap-2">
          <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/15" aria-label={muted ? "Unmute" : "Mute"} onClick={() => setMuted((m) => !m)}>
            {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setVolume(Number(e.target.value));
              setMuted(false);
            }}
            className="w-28 accent-white"
            aria-label="Volume"
          />
        </div>
        <label className="ml-auto flex items-center gap-2">
          <span className="text-white/80">Speed</span>
          <select
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="min-h-[36px] rounded-lg border border-white/30 bg-white/10 px-2 text-white"
            aria-label="Playback speed"
          >
            {[0.75, 1, 1.25, 1.5, 2].map((r) => (
              <option key={r} value={r} className="text-ink">
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

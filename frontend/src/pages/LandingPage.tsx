import { ArrowRight, Github, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Footer } from "../components/Footer";
import { cx, formatClock } from "../lib/format";
import { useApp } from "../state";

const REPO = "https://github.com/balajigullapalli/voicecraft-studio";
const SAMPLE = `${import.meta.env?.BASE_URL ?? "/"}samples/heart-demo.mp3`;

// The demo clip's lines with their start/end times (seconds), measured from the audio.
const TRANSCRIPT: [number, number, string][] = [
  [0.24, 2.16, "Still paying for AI voiceovers?"],
  [3.05, 5.48, "Most AI voice tools run on credits."],
  [5.99, 9.79, "The free plan runs out fast, and every long script costs you more."],
  [10.31, 12.8, "Make a few videos a week, and you're paying every month."],
  [13.72, 15.29, "So I built my own, with Claude."],
  [15.79, 18.83, "It's called VoiceCraft Studio, and it runs right in your browser."],
  [19.3, 22.04, "No credits. No sign-up. No limits."],
];
const CLIP_END = 22.6;

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-paper dark:bg-paper dark:text-ink" aria-hidden>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
          <rect x="1" y="7" width="2" height="4" rx="1" />
          <rect x="5" y="4" width="2" height="10" rx="1" />
          <rect x="9" y="1" width="2" height="16" rx="1" fill="#c65d3b" />
          <rect x="13" y="5" width="2" height="8" rx="1" />
        </svg>
      </span>
      <span className="font-display text-xl font-semibold tracking-tight">VoiceCraft</span>
    </span>
  );
}

function SamplePlayer() {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = audio.current;
      if (el) {
        setTime(el.currentTime);
        if (el.currentTime >= CLIP_END) {
          el.pause();
          el.currentTime = 0;
          setTime(0);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = async () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        /* blocked until the user interacts; they just did, so ignore */
      }
    } else el.pause();
  };

  const current = TRANSCRIPT.findIndex(([s, e]) => time >= s - 0.05 && time <= e + 0.4);

  return (
    <figure className="rounded-[22px] border border-paper-line bg-paper-card p-5 shadow-lift dark:border-night-line dark:bg-night-card sm:p-6">
      <audio
        ref={audio}
        src={SAMPLE}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className="flex items-center gap-4">
        <button
          onClick={toggle}
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-paper transition hover:scale-105 dark:bg-paper dark:text-ink"
          aria-label={playing ? "Pause the sample" : "Play the sample"}
        >
          {playing ? <Pause size={22} /> : <Play size={22} className="ml-0.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Hear it first</p>
          <p className="text-sm text-ink-faint dark:text-white/50">The “Heart” voice, straight out of VoiceCraft. No edits.</p>
        </div>
        <span className="text-sm tabular-nums text-ink-faint dark:text-white/50">
          {formatClock(time)} / {formatClock(CLIP_END)}
        </span>
      </div>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10">
        <div className="h-full bg-clay-500 transition-[width] duration-100" style={{ width: `${(time / CLIP_END) * 100}%` }} />
      </div>
      <blockquote className="mt-5 space-y-2 font-display text-[19px] leading-snug sm:text-[21px]">
        {TRANSCRIPT.map(([s, e, text], i) => {
          const active = i === current;
          const words = text.split(" ");
          const share = active ? Math.min(1, Math.max(0, (time - s) / (e - s))) : 0;
          return (
            <p key={i} className={cx("transition-colors duration-300", active ? "text-ink dark:text-white" : time > e ? "text-ink-soft dark:text-white/60" : "text-ink-faint/70 dark:text-white/35")}>
              {active
                ? words.map((w, k) => (
                    <span key={k} className={k / words.length <= share ? "text-clay-600 dark:text-clay-300" : undefined}>
                      {w}{" "}
                    </span>
                  ))
                : text}
            </p>
          );
        })}
      </blockquote>
    </figure>
  );
}

const STEPS = [
  ["Paste your script", "Any length, straight from your doc. Motion graphics, on-screen text, B-roll and other visual cues are skipped automatically."],
  ["Pick a voice, or use yours", "37 English voices, American and British, or clone your own voice from a short recording."],
  ["Download the MP3", "Volume is levelled for YouTube, pauses sound natural, and you can grab a matching subtitle file too."],
];

const FEATURES = [
  ["Ignores your visual notes", "Lines like “Motion graphic: …”, “ON-SCREEN TEXT: …”, (B-roll of…), [SFX] and Visual | Audio tables stay in your script but are never read aloud."],
  ["Use your own voice", "Record or upload 15 to 30 seconds of yourself talking, and VoiceCraft reads your whole script in your voice. The recording never leaves your device."],
  ["No length limit", "Paste a whole video script. It is split at sentence boundaries and joined back seamlessly."],
  ["Pauses that breathe", "Short, natural or long pauses between sentences and paragraphs, so you have room for B-roll."],
  ["Say names right", "A pronunciation list fixes product names and acronyms, like “SAM Pro” read as “Sam Pro”."],
  ["Subtitles included", "Download an .srt file timed to your voiceover and drop it straight into YouTube."],
  ["Private by design", "The voice model runs on your device. Your script is never uploaded anywhere."],
  ["Yours to change", "Open source under the MIT license. Fork it, tweak the voices, ship your own version."],
];

const COMPARE: [string, string, string][] = [
  ["Price", "Free, always", "Free tier, then a monthly plan"],
  ["Account", "None", "Sign-up required"],
  ["Script length", "No limit", "Limited by your credits"],
  ["Where your script goes", "Stays on your device", "Uploaded to their servers"],
  ["Voices", "37 English voices plus your own cloned voice; more languages in the PC app", "Big libraries, many languages, voice cloning"],
];

const FAQ: [string, string][] = [
  [
    "Is it really free?",
    "Yes. There is no server doing the work, so there is nothing to pay for. The site is hosted on GitHub Pages and the voice model runs in your browser.",
  ],
  [
    "Where does my script go?",
    "Nowhere. The only things this page downloads are the app itself and the voice model you pick (about 90 MB for Kokoro or 260 MB for Supertonic, once). A small public counter also records page views.",
  ],
  [
    "Can I use the audio in monetized videos?",
    "The Kokoro voice model is released under the Apache 2.0 license, which allows commercial use. A few voices were trained on datasets that ask for credit, so check the model page if you want to be thorough. This isn't legal advice.",
  ],
  [
    "Why only English in the browser?",
    "The other languages need speech tools that don't run inside a browser yet. The free PC app adds Hindi, Japanese, German, Korean and more, plus Qwen3-TTS with emotion and style control.",
  ],
  [
    "It's slow on my phone.",
    "Generating speech is heavy work for a phone. A laptop or desktop with Chrome or Edge is much faster. The first run is also slower because the model is downloading.",
  ],
];

// The app uses the URL hash for pages, so in-page links scroll instead of changing it.
const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function LandingPage() {
  const { go } = useApp();
  const open = () => go("studio");

  return (
    <div className="min-h-screen bg-paper text-ink dark:bg-night dark:text-white/90">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-1 text-[15px] sm:gap-2" aria-label="Main">
          <button onClick={() => scrollTo("how")} className="hidden rounded-lg px-3 py-2 text-ink-soft hover:text-ink sm:inline dark:text-white/60 dark:hover:text-white">
            How it works
          </button>
          <button onClick={() => scrollTo("faq")} className="hidden rounded-lg px-3 py-2 text-ink-soft hover:text-ink sm:inline dark:text-white/60 dark:hover:text-white">
            FAQ
          </button>
          <a href={REPO} target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 text-ink-soft hover:text-ink dark:text-white/60 dark:hover:text-white" aria-label="GitHub">
            <Github size={19} />
          </a>
          <button onClick={open} className="btn ml-1 bg-ink text-paper hover:bg-ink/90 dark:bg-paper dark:text-ink">
            Open the studio
          </button>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-24 lg:pt-14">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.14em] text-clay-600 dark:text-clay-300">Free · open source · runs in your browser</p>
            <h1 className="mt-4 font-display text-[44px] font-semibold leading-[1.02] tracking-tight sm:text-[60px]">
              Turn your script into a voiceover. <span className="italic text-clay-600 dark:text-clay-300">Skip the credits.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-ink-soft dark:text-white/70">
              Paste a YouTube script, choose a voice and download an MP3. VoiceCraft runs on your own device, so there's no account, no monthly
              plan, and your script never gets uploaded.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={open} className="btn min-h-[52px] bg-clay-500 px-6 text-base text-white hover:bg-clay-600">
                Open the studio <ArrowRight size={18} />
              </button>
              <a href={REPO} target="_blank" rel="noreferrer" className="btn-ghost min-h-[52px] px-5 text-base">
                <Github size={18} /> See the code
              </a>
            </div>
            <p className="mt-5 text-sm text-ink-faint dark:text-white/50">Works best in Chrome or Edge on a laptop. The first run downloads the voice model once (90 to 260 MB).</p>
          </div>
          <SamplePlayer />
        </section>

        {/* How it works */}
        <section id="how" className="border-y border-paper-line bg-paper-card/60 dark:border-night-line dark:bg-night-card/40">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="font-display text-[34px] font-semibold tracking-tight sm:text-[40px]">Three steps, about a minute.</h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="border-t-2 border-ink pt-5 dark:border-white/80">
                  <span className="font-display text-[44px] leading-none text-clay-500">{i + 1}</span>
                  <h3 className="mt-3 text-lg font-semibold">{title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-soft dark:text-white/65">{text}</p>
                </li>
              ))}
            </ol>
            <button onClick={open} className="btn mt-10 bg-ink text-paper hover:bg-ink/90 dark:bg-paper dark:text-ink">
              Try it with your script <ArrowRight size={17} />
            </button>
          </div>
        </section>

        {/* Why */}
        <section className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
          <h2 className="font-display text-[34px] font-semibold tracking-tight sm:text-[40px]">Why this exists</h2>
          <div className="mt-6 space-y-5 text-[18px] leading-relaxed text-ink-soft dark:text-white/70">
            <p>
              I make videos for my channel, and every voiceover was costing me credits. A long script would eat a month's allowance in one go,
              and I'd be back to paying for a bigger plan.
            </p>
            <p>
              Good open-source voice models exist now, so I built VoiceCraft with Claude: a simple studio that runs them right in the browser.
              The whole thing is on GitHub. Use it, change it, or build something better on top of it.
            </p>
          </div>
        </section>

        {/* Features */}
        <section className="border-t border-paper-line dark:border-night-line">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="font-display text-[34px] font-semibold tracking-tight sm:text-[40px]">Made for people who publish.</h2>
            <dl className="mt-10 grid gap-x-12 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(([title, text]) => (
                <div key={title}>
                  <dt className="flex items-center gap-2 text-lg font-semibold">
                    <span className="h-2 w-2 rounded-full bg-clay-500" aria-hidden />
                    {title}
                  </dt>
                  <dd className="mt-2 leading-relaxed text-ink-soft dark:text-white/65">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Comparison */}
        <section className="bg-ink text-paper dark:bg-black/40">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="font-display text-[34px] font-semibold tracking-tight sm:text-[40px]">An honest comparison</h2>
            <p className="mt-3 max-w-2xl text-paper/70">Paid voice tools do more. If you mostly need a clean English narrator for your videos, you may not need them.</p>
            <div className="mt-10 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[15px]">
                <thead>
                  <tr className="border-b border-paper/20 text-paper/60">
                    <th className="py-3 pr-4 font-medium" />
                    <th className="py-3 pr-4 font-semibold text-paper">VoiceCraft</th>
                    <th className="py-3 font-medium">Credit-based voice tools</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map(([row, ours, theirs]) => (
                    <tr key={row} className="border-b border-paper/10 align-top">
                      <td className="py-4 pr-4 text-paper/60">{row}</td>
                      <td className="py-4 pr-4 font-medium">{ours}</td>
                      <td className="py-4 text-paper/75">{theirs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
          <h2 className="font-display text-[34px] font-semibold tracking-tight sm:text-[40px]">Questions</h2>
          <div className="mt-8 divide-y divide-paper-line border-y border-paper-line dark:divide-night-line dark:border-night-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
                  {q}
                  <span className="text-2xl leading-none text-clay-500 transition group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 leading-relaxed text-ink-soft dark:text-white/65">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Closing call to action */}
        <section className="border-t border-paper-line dark:border-night-line">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center">
            <h2 className="font-display text-[30px] font-semibold leading-tight tracking-tight sm:text-[36px]">Your next voiceover is one paste away.</h2>
            <button onClick={open} className="btn min-h-[52px] bg-clay-500 px-6 text-base text-white hover:bg-clay-600">
              Open the studio <ArrowRight size={18} />
            </button>
          </div>
        </section>
      </main>

      <div className="mx-auto max-w-6xl px-5 pb-10 sm:px-8">
        <Footer />
      </div>
    </div>
  );
}

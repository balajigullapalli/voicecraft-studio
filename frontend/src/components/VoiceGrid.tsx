import { Heart, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Provider, Voice } from "../lib/api";
import { cx } from "../lib/format";
import { PERSONALITIES } from "../lib/options";
import { usePreview } from "../hooks/usePreview";
import { useApp } from "../state";
import { VoiceCard } from "./VoiceCard";

type Entry = { provider: Provider; voice: Voice };

type Props = {
  entries: Entry[];
  language?: string; // language to preview in (Studio); defaults to each voice's own language
  showEngine?: boolean;
  compact?: boolean;
};

export function VoiceGrid({ entries, language, showEngine, compact }: Props) {
  const { catalog, studio, favorites, toggleFavorite, selectVoice, toast } = useApp();
  const { play, statusFor } = usePreview();
  const [query, setQuery] = useState("");
  const [gender, setGender] = useState<"all" | "female" | "male">("all");
  const [personality, setPersonality] = useState("all");
  const [favOnly, setFavOnly] = useState(false);
  const langName = (code: string) => catalog.languages.find((l) => l.code === code)?.name ?? code;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries
      .filter(({ voice, provider }) => {
        if (gender !== "all" && voice.gender !== gender) return false;
        if (personality !== "all" && voice.personality !== personality) return false;
        if (favOnly && !favorites.includes(`${provider.id}:${voice.id}`)) return false;
        if (!q) return true;
        return [voice.name, voice.accent, voice.personality, voice.description, langName(voice.language)].join(" ").toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const fa = favorites.includes(`${a.provider.id}:${a.voice.id}`) ? 0 : 1;
        const fb = favorites.includes(`${b.provider.id}:${b.voice.id}`) ? 0 : 1;
        return fa - fb;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, query, gender, personality, favOnly, favorites]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input className="input pl-10" placeholder="Search voices" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search voices" />
        </label>
        <select className="input w-auto" value={gender} onChange={(e) => setGender(e.target.value as typeof gender)} aria-label="Voice category">
          <option value="all">All voices</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
        </select>
        {!compact && (
          <select className="input w-auto" value={personality} onChange={(e) => setPersonality(e.target.value)} aria-label="Personality">
            <option value="all">Any personality</option>
            {PERSONALITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        )}
        <button className={cx("chip", favOnly && "chip-on")} aria-pressed={favOnly} onClick={() => setFavOnly((f) => !f)}>
          <Heart size={15} /> Favourites
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="hint rounded-2xl border border-dashed border-paper-line px-4 py-8 text-center dark:border-night-line">
          No voices match these filters.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ provider, voice }) => {
            const lang = language && voice.languages.includes(language) ? language : voice.language;
            const reason = !provider.installed ? provider.install_hint : undefined;
            return (
              <VoiceCard
                key={`${provider.id}:${voice.id}`}
                voice={voice}
                languageName={langName(voice.language)}
                engineName={showEngine ? provider.name : undefined}
                selected={studio.provider === provider.id && studio.voices[provider.id] === voice.id}
                favorite={favorites.includes(`${provider.id}:${voice.id}`)}
                preview={statusFor(provider.id, voice.id, lang)}
                disabledReason={reason}
                onPreview={() => void play(provider.id, voice.id, lang)}
                onSelect={() => {
                  selectVoice(provider.id, voice.id);
                  toast("success", `${voice.name} (${provider.name}) selected.`);
                }}
                onFavorite={() => toggleFavorite(provider.id, voice.id)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

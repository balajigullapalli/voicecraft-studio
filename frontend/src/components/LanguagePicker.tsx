import { Check, ChevronDown, Globe2, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Language, Provider } from "../lib/api";
import { cx } from "../lib/format";

type Props = {
  languages: Language[];
  providers: Provider[];
  value: string;
  providerId: string;
  onChange: (code: string) => void;
};

/** Custom accessible listbox showing which engines speak each language. */
export function LanguagePicker({ languages, providers, value, providerId, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const current = languages.find((l) => l.code === value);
  const name = (id: string) => providers.find((p) => p.id === id)?.name ?? id;

  useEffect(() => {
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    if (open) setActive(Math.max(0, languages.findIndex((l) => l.code === value)));
  }, [open, languages, value]);

  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "Escape") setOpen(false);
    if (e.key === "ArrowDown") setActive((a) => Math.min(languages.length - 1, a + 1));
    if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    if (e.key === "Enter") {
      e.preventDefault();
      const l = languages[active];
      if (l?.providers.length) {
        onChange(l.code);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${current?.name ?? value}`}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-paper-line bg-white px-4 text-left transition hover:border-violet-300 dark:border-night-line dark:bg-white/5"
      >
        <Globe2 size={18} className="text-violet-600 dark:text-violet-300" />
        <span className="flex-1">
          <span className="block font-semibold">{current?.name ?? "Choose a language"}</span>
          {current && (
            <span className="block text-xs text-ink-faint dark:text-white/50">
              {current.native} · {current.providers.length ? current.providers.map(name).join(", ") : "not available"}
            </span>
          )}
        </span>
        <ChevronDown size={18} className={cx("transition", open && "rotate-180")} />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Languages"
          className="absolute z-30 mt-2 max-h-[380px] w-full overflow-y-auto rounded-2xl border border-paper-line bg-white p-1.5 shadow-lift dark:border-night-line dark:bg-night-card"
        >
          {languages.map((l, i) => {
            const usable = l.providers.length > 0;
            const thisEngine = l.providers.includes(providerId);
            return (
              <li
                key={l.code}
                role="option"
                aria-selected={l.code === value}
                aria-disabled={!usable}
                onMouseEnter={() => setActive(i)}
                onClick={() => {
                  if (!usable) return;
                  onChange(l.code);
                  setOpen(false);
                }}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5",
                  i === active && "bg-violet-50 dark:bg-white/10",
                  !usable && "cursor-not-allowed opacity-60",
                )}
              >
                <span className="mt-0.5 w-4">{l.code === value ? <Check size={16} className="text-violet-600" /> : !usable ? <Lock size={14} /> : null}</span>
                <span className="flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold">{l.name}</span>
                    <span className="text-sm text-ink-faint dark:text-white/50">{l.native}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-soft dark:text-white/60">
                    {usable
                      ? thisEngine
                        ? `Available in ${l.providers.map(name).join(" and ")}`
                        : `Switches to ${l.providers.map(name).join(" or ")}`
                      : l.note}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

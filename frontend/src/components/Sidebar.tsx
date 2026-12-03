import { AudioLines, FolderOpen, History, Home, Info, Library, Menu, Mic2, Settings, X } from "lucide-react";
import { useState } from "react";
import { Page, useApp } from "../state";
import { cx } from "../lib/format";
import { BROWSER_MODE } from "../lib/api";

const ITEMS: { id: Page; label: string; icon: typeof Mic2 }[] = [
  ...(BROWSER_MODE ? [{ id: "home" as Page, label: "Home", icon: Home }] : []),
  { id: "studio", label: "Voiceover Studio", icon: Mic2 },
  { id: "voices", label: "Voice Library", icon: Library },
  { id: "projects", label: "My Projects", icon: FolderOpen },
  { id: "history", label: "Audio History", icon: History },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

export function Logo() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand text-white shadow-lift">
        <AudioLines size={20} />
      </span>
      <span className="leading-tight">
        <span className="block font-display text-[19px] font-semibold tracking-tight">VoiceCraft</span>
        <span className="block text-xs font-medium text-ink-faint dark:text-white/50">{BROWSER_MODE ? "Studio · runs in your browser" : "Studio · runs on your PC"}</span>
      </span>
    </div>
  );
}

export function Sidebar() {
  const { page, go, catalog } = useApp();
  const [open, setOpen] = useState(false);
  const ready = catalog.providers.filter((p) => p.installed);

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => {
            go(id);
            setOpen(false);
          }}
          aria-current={page === id ? "page" : undefined}
          className={cx(
            "flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-[15px] font-medium transition",
            page === id
              ? "bg-white text-violet-700 shadow-soft dark:bg-white/10 dark:text-white"
              : "text-ink-soft hover:bg-white/70 hover:text-ink dark:text-white/60 dark:hover:bg-white/5 dark:hover:text-white",
          )}
        >
          <Icon size={18} />
          {label}
        </button>
      ))}
    </nav>
  );

  const status = (
    <div className="rounded-2xl border border-paper-line bg-white/60 p-3 text-xs dark:border-night-line dark:bg-white/5">
      <div className="flex items-center gap-2 font-semibold">
        <span
          className={cx(
            "h-2 w-2 rounded-full",
            catalog.error ? "bg-red-500" : ready.length ? "bg-emerald-500" : "bg-amber-500",
          )}
        />
        {catalog.error ? "Server offline" : ready.length ? `${ready.length} voice engine${ready.length > 1 ? "s" : ""} ready` : "No engine installed"}
      </div>
      <p className="mt-1 text-ink-faint dark:text-white/50">
        {catalog.hardware?.gpu ? catalog.hardware.gpu.name : catalog.hardware ? "CPU mode" : "Checking hardware…"}
      </p>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-paper-line bg-paper/90 px-4 py-3 backdrop-blur lg:hidden dark:border-night-line dark:bg-night/90">
        <Logo />
        <button className="btn-icon" aria-label="Open menu" onClick={() => setOpen(true)}>
          <Menu />
        </button>
      </header>

      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-paper-line p-5 lg:flex dark:border-night-line">
        <div className="flex flex-col gap-8">
          <Logo />
          {nav}
        </div>
        {status}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col justify-between bg-paper p-5 dark:bg-night">
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between">
                <Logo />
                <button className="btn-icon" aria-label="Close menu" onClick={() => setOpen(false)}>
                  <X />
                </button>
              </div>
              {nav}
            </div>
            {status}
          </div>
        </div>
      )}
    </>
  );
}

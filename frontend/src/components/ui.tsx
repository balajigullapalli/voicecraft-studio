import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, HelpCircle, Info, X } from "lucide-react";
import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { useApp } from "../state";
import { cx } from "../lib/format";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            role={t.kind === "error" ? "alert" : "status"}
            className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-paper-line bg-white p-3.5 text-sm shadow-lift dark:border-night-line dark:bg-night-card"
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-500" size={18} />
            ) : t.kind === "error" ? (
              <AlertCircle className="mt-0.5 shrink-0 text-coral-500" size={18} />
            ) : (
              <Info className="mt-0.5 shrink-0 text-violet-500" size={18} />
            )}
            <p className="flex-1">{t.text}</p>
            <button className="text-ink-faint hover:text-ink" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
              <X size={16} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Tip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        className="text-ink-faint hover:text-violet-600 dark:text-white/40"
        aria-label="More info"
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
      >
        <HelpCircle size={15} />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-30 mb-2 w-64 -translate-x-1/2 rounded-xl bg-ink px-3 py-2 text-xs font-normal leading-relaxed text-white shadow-lift"
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function Field({ label, tip, children, hint }: { label: string; tip?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <span className="label">{label}</span>
        {tip && <Tip text={tip} />}
      </div>
      {children}
      {hint && <p className="hint text-xs">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string; help?: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.help}
          onClick={() => onChange(o.value)}
          className={cx("chip", value === o.value && "chip-on")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
      <span>
        <span className="text-sm font-medium">{label}</span>
        {help && <span className="block text-xs text-ink-faint dark:text-white/50">{help}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition",
          checked ? "bg-violet-600" : "bg-ink/15 dark:bg-white/20",
        )}
      >
        <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </label>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            ref={ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 16, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            className={cx("card relative flex max-h-[90vh] w-full flex-col overflow-hidden", wide ? "max-w-4xl" : "max-w-lg")}
          >
            <div className="flex items-center justify-between border-b border-paper-line px-6 py-4 dark:border-night-line">
              <h2 className="font-display text-xl font-semibold">{title}</h2>
              <button className="btn-icon" aria-label="Close" onClick={onClose}>
                <X size={18} />
              </button>
            </div>
            <div className="overflow-y-auto p-6">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">{icon}</span>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      <p className="hint max-w-md">{text}</p>
      {action}
    </div>
  );
}

export function PageHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-[34px] font-semibold tracking-tight sm:text-[44px] sm:leading-[1.05]">{title}</h1>
        {text && <p className="hint mt-2 max-w-2xl text-base">{text}</p>}
      </div>
      {children}
    </div>
  );
}

export function ServerOffline() {
  const { catalog, reloadCatalog } = useApp();
  if (!catalog.error) return null;
  return (
    <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-coral-400/40 bg-coral-400/10 px-4 py-3 text-sm">
      <AlertCircle className="text-coral-500" size={18} />
      <span className="flex-1">{catalog.error}</span>
      <button className="btn-ghost" onClick={() => void reloadCatalog()}>
        Try again
      </button>
    </div>
  );
}

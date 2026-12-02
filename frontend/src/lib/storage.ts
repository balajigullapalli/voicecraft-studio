import { useEffect, useRef, useState } from "react";

export function readStore<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : { ...(fallback as object), ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

function readRaw<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** useState that is saved to localStorage (debounced) and restored on load. */
export function useStored<T>(key: string, fallback: T, delay = 300) {
  const [value, setValue] = useState<T>(() =>
    fallback !== null && typeof fallback === "object" && !Array.isArray(fallback)
      ? readStore(key, fallback)
      : readRaw(key, fallback),
  );
  const timer = useRef<number>();
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* storage full or blocked: keep working in memory */
      }
    }, delay);
    return () => window.clearTimeout(timer.current);
  }, [key, value, delay]);
  return [value, setValue] as const;
}

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, BROWSER_MODE, Hardware, Language, Pronunciation, Provider, Voice } from "./lib/api";
import { useStored } from "./lib/storage";
import { uid } from "./lib/format";

export type Page = "home" | "studio" | "voices" | "projects" | "history" | "settings" | "about";

export type StudioState = {
  language: string;
  provider: string;
  voices: Record<string, string>; // last selected voice per engine
  speed: number;
  emotion: string;
  intensity: string;
  narration_style: string;
  pause_preset: "short" | "natural" | "long";
  mode: "original" | "natural";
  output_format: "mp3" | "wav" | "both";
  mp3_bitrate: number;
  loudness_normalize: boolean;
  trim_silence: boolean;
  chunk_chars: number | null;
  skip_bracketed: boolean;
  pronunciations: Pronunciation[];
  auto_detect: boolean;
};

export type AppSettings = {
  theme: "system" | "light" | "dark";
  defaultLanguage: string;
  defaultProvider: string;
  defaultVoice: string;
  defaultStyle: string;
  defaultFormat: "mp3" | "wav" | "both";
};

export type Project = {
  id: string;
  name: string;
  script: string;
  studio: StudioState;
  updatedAt: number;
};

export type Toast = { id: string; kind: "success" | "error" | "info"; text: string };

export const DEFAULT_STUDIO: StudioState = {
  language: "en-US",
  provider: "kokoro",
  voices: { kokoro: "af_heart", qwen3: "Ryan" },
  speed: 1,
  emotion: "neutral",
  intensity: "balanced",
  narration_style: "natural",
  pause_preset: "natural",
  mode: "original",
  output_format: "mp3",
  mp3_bitrate: 192,
  loudness_normalize: true,
  trim_silence: true,
  chunk_chars: null,
  skip_bracketed: true,
  pronunciations: [],
  auto_detect: false,
};

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  defaultLanguage: "en-US",
  defaultProvider: "kokoro",
  defaultVoice: "",
  defaultStyle: "natural",
  defaultFormat: "mp3",
};

type Catalog = {
  providers: Provider[];
  languages: Language[];
  hardware: Hardware | null;
  loading: boolean;
  error: string | null;
};

export type Ctx = {
  page: Page;
  go: (p: Page) => void;
  catalog: Catalog;
  reloadCatalog: () => Promise<void>;
  script: string;
  setScript: (s: string) => void;
  studio: StudioState;
  setStudio: (patch: Partial<StudioState>) => void;
  settings: AppSettings;
  setSettings: (patch: Partial<AppSettings>) => void;
  favorites: string[];
  toggleFavorite: (provider: string, voice: string) => void;
  activeJobId: string | null;
  setActiveJobId: (id: string | null) => void;
  projects: Project[];
  saveProject: (name?: string, id?: string) => Project;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  openProject: (id: string) => void;
  currentProjectId: string | null;
  toasts: Toast[];
  toast: (kind: Toast["kind"], text: string) => void;
  dismissToast: (id: string) => void;
  provider: Provider | undefined;
  voice: Voice | undefined;
  selectVoice: (providerId: string, voiceId: string) => void;
};

export const AppContext = createContext<Ctx | null>(null);

function pageFromHash(): Page {
  const h = window.location.hash.replace("#", "") as Page;
  const pages: Page[] = ["studio", "voices", "projects", "history", "settings", "about"];
  if (BROWSER_MODE) pages.push("home");
  // The hosted site opens on the landing page; the PC app goes straight to the studio.
  return pages.includes(h) ? h : BROWSER_MODE ? "home" : "studio";
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<Page>(pageFromHash);
  const [catalog, setCatalog] = useState<Catalog>({ providers: [], languages: [], hardware: null, loading: true, error: null });
  const [script, setScript] = useStored<string>("vc.script", "", 500);
  const [settings, setSettingsRaw] = useStored<AppSettings>("vc.settings", DEFAULT_SETTINGS);
  const [studio, setStudioRaw] = useStored<StudioState>("vc.studio", {
    ...DEFAULT_STUDIO,
    language: DEFAULT_SETTINGS.defaultLanguage,
  });
  const [favorites, setFavorites] = useStored<string[]>("vc.favorites", []);
  const [activeJobId, setActiveJobId] = useStored<string | null>("vc.activeJob", null, 0);
  const [projects, setProjects] = useStored<Project[]>("vc.projects", []);
  const [currentProjectId, setCurrentProjectId] = useStored<string | null>("vc.currentProject", null, 0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((p: Page) => {
    window.location.hash = p;
    setPage(p);
    window.scrollTo({ top: 0 });
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (kind: Toast["kind"], text: string) => {
      const id = uid();
      setToasts((t) => [...t.slice(-3), { id, kind, text }]);
      window.setTimeout(() => dismissToast(id), kind === "error" ? 8000 : 4500);
    },
    [dismissToast],
  );

  const reloadCatalog = useCallback(async () => {
    setCatalog((c) => ({ ...c, loading: true, error: null }));
    try {
      const [voices, langs, system] = await Promise.all([api.voices(), api.languages(), api.system()]);
      setCatalog({ providers: voices.providers, languages: langs.languages, hardware: system.hardware, loading: false, error: null });
      // If the saved engine isn't offered here (e.g. browser edition), switch to an available one.
      setStudioRaw((st) => {
        if (voices.providers.some((p) => p.id === st.provider)) return st;
        const next =
          voices.providers.find((p) => p.id === system.default_provider && p.installed) ??
          voices.providers.find((p) => p.installed) ??
          voices.providers[0];
        if (!next) return st;
        const language = next.languages.includes(st.language) ? st.language : next.languages[0];
        const voice = st.voices[next.id] ?? next.voices.find((v) => v.languages.includes(language))?.id;
        return { ...st, provider: next.id, language, voices: voice ? { ...st.voices, [next.id]: voice } : st.voices };
      });
    } catch (e) {
      setCatalog((c) => ({ ...c, loading: false, error: e instanceof ApiError ? e.message : String(e) }));
    }
  }, [setStudioRaw]);

  useEffect(() => {
    void reloadCatalog();
  }, [reloadCatalog]);

  // Theme
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        settings.theme === "dark" || (settings.theme === "system" && media.matches),
      );
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

  const setStudio = useCallback((patch: Partial<StudioState>) => setStudioRaw((s) => ({ ...s, ...patch })), [setStudioRaw]);
  const setSettings = useCallback((patch: Partial<AppSettings>) => setSettingsRaw((s) => ({ ...s, ...patch })), [setSettingsRaw]);

  const toggleFavorite = useCallback(
    (provider: string, voice: string) => {
      const key = `${provider}:${voice}`;
      setFavorites((f) => (f.includes(key) ? f.filter((x) => x !== key) : [...f, key]));
    },
    [setFavorites],
  );

  const provider = catalog.providers.find((p) => p.id === studio.provider);
  const voice = provider?.voices.find((v) => v.id === studio.voices[studio.provider]);

  const selectVoice = useCallback(
    (providerId: string, voiceId: string) => {
      setStudioRaw((s) => {
        const p = catalog.providers.find((x) => x.id === providerId);
        const v = p?.voices.find((x) => x.id === voiceId);
        const language = v && !v.languages.includes(s.language) ? v.language : s.language;
        return { ...s, provider: providerId, language, voices: { ...s.voices, [providerId]: voiceId } };
      });
    },
    [catalog.providers, setStudioRaw],
  );

  const saveProject = useCallback(
    (name?: string, id?: string) => {
      const existing = projects.find((p) => p.id === (id ?? currentProjectId));
      const project: Project = {
        id: existing?.id ?? uid(),
        name: name ?? existing?.name ?? (script.trim().split(/\s+/).slice(0, 6).join(" ") || "Untitled project"),
        script,
        studio,
        updatedAt: Date.now(),
      };
      setProjects((list) => [project, ...list.filter((p) => p.id !== project.id)]);
      setCurrentProjectId(project.id);
      return project;
    },
    [projects, currentProjectId, script, studio, setProjects, setCurrentProjectId],
  );

  const renameProject = useCallback(
    (id: string, name: string) => setProjects((list) => list.map((p) => (p.id === id ? { ...p, name, updatedAt: Date.now() } : p))),
    [setProjects],
  );
  const deleteProject = useCallback(
    (id: string) => {
      setProjects((list) => list.filter((p) => p.id !== id));
      if (currentProjectId === id) setCurrentProjectId(null);
    },
    [setProjects, currentProjectId, setCurrentProjectId],
  );
  const openProject = useCallback(
    (id: string) => {
      const p = projects.find((x) => x.id === id);
      if (!p) return;
      setScript(p.script);
      setStudioRaw({ ...DEFAULT_STUDIO, ...p.studio });
      setCurrentProjectId(p.id);
      go("studio");
    },
    [projects, setScript, setStudioRaw, setCurrentProjectId, go],
  );

  const value = useMemo<Ctx>(
    () => ({
      page, go, catalog, reloadCatalog, script, setScript, studio, setStudio, settings, setSettings,
      favorites, toggleFavorite, activeJobId, setActiveJobId, projects, saveProject, renameProject,
      deleteProject, openProject, currentProjectId, toasts, toast, dismissToast, provider, voice, selectVoice,
    }),
    [page, go, catalog, reloadCatalog, script, setScript, studio, setStudio, settings, setSettings, favorites,
      toggleFavorite, activeJobId, setActiveJobId, projects, saveProject, renameProject, deleteProject, openProject,
      currentProjectId, toasts, toast, dismissToast, provider, voice, selectVoice],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

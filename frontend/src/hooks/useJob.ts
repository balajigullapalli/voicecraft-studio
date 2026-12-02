import { useEffect, useRef, useState } from "react";
import { api, ApiError, Job } from "../lib/api";
import { useApp } from "../state";

/** Polls the active job (real progress from the server) and survives page reloads. */
export function useActiveJob() {
  const { activeJobId, setActiveJobId, toast, reloadCatalog } = useApp();
  const [job, setJob] = useState<Job | null>(null);
  const lastStatus = useRef<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!activeJobId) {
      setJob(null);
      return;
    }
    let stop = false;
    let timer: number;
    const tick = async () => {
      try {
        const j = await api.job(activeJobId);
        if (stop) return;
        setJob(j);
        if (lastStatus.current && lastStatus.current !== j.status) {
          if (j.status === "completed") {
            toast("success", "Your voiceover is ready to play and download.");
            void reloadCatalog(); // refresh measured speed
          }
          if (j.status === "failed") toast("error", "The voiceover could not be finished. See the details below.");
        }
        lastStatus.current = j.status;
        if (j.status === "queued" || j.status === "running") timer = window.setTimeout(tick, 1000);
      } catch (e) {
        if (stop) return;
        if (e instanceof ApiError && e.status === 404) {
          setActiveJobId(null);
          return;
        }
        timer = window.setTimeout(tick, 3000); // server restarting or briefly unreachable
      }
    };
    lastStatus.current = null;
    void tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [activeJobId, nonce, setActiveJobId, toast, reloadCatalog]);

  /** Start polling again, e.g. after resuming the same job. */
  const poll = () => setNonce((n) => n + 1);
  return { job, setJob, poll };
}

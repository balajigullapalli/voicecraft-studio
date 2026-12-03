import { Eye, Github } from "lucide-react";
import { BROWSER_MODE } from "../lib/api";

const REPO = "https://github.com/balajigullapalli/voicecraft-studio";
// Public page-view counter (hits.sh). Only the hosted browser edition loads it,
// so the offline PC app never contacts a third-party server.
const COUNTER_KEY = "balajigullapalli.github.io/voicecraft-studio";

export function Footer() {
  return (
    <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-paper-line pt-6 text-sm text-ink-soft dark:border-night-line dark:text-white/60">
      <span>VoiceCraft Studio · free &amp; open source · built with Claude</span>
      <span className="flex items-center gap-4">
        <a className="inline-flex items-center gap-1.5 font-medium hover:text-violet-700 dark:hover:text-white" href={REPO} target="_blank" rel="noreferrer">
          <Github size={16} /> GitHub
        </a>
        {BROWSER_MODE && (
          <a
            className="inline-flex items-center gap-1.5"
            href={`https://hits.sh/${COUNTER_KEY}/`}
            target="_blank"
            rel="noreferrer"
            title="Page views"
          >
            <Eye size={16} />
            <img
              src={`https://hits.sh/${COUNTER_KEY}.svg?label=views&color=7c3aed&labelColor=1d1730`}
              alt="Page views"
              height={20}
              className="h-5"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </a>
        )}
      </span>
    </footer>
  );
}

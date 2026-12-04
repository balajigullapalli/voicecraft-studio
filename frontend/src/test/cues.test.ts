import { describe, expect, it } from "vitest";
import { findCues, prepareScript } from "../lib/browser/text";

const SCRIPT = `## Scene 1 – Hook
[0:00 - 0:05]
**Visual:** Motion graphic of a credit meter draining to zero.
Hook (0-5s): Still paying for AI voiceovers?
(B-roll of someone staring at a pricing page)
Most AI voice tools run on credits. (Sound familiar?)

ON-SCREEN TEXT: "Credits: 0"
SFX: cash register
Narrator: So I built my own, with Claude. <MG: VoiceCraft logo pops in>

| Visual | Audio |
|---|---|
| Screen recording of the studio | Paste your script. |
| Zoom on voice cards | Pick a voice. |

EXT. OFFICE - DAY
CTA: Link in the description. {Lower third: github.com/example}
Editor's note: add captions here.
Thanks for watching!`;

describe("visual and production cues", () => {
  it("skips cues and keeps the narration (same result as the PC app)", () => {
    const p = prepareScript(SCRIPT, "en-US", "original", 300, [], true);
    expect(p.paragraphs).toEqual([
      "Still paying for AI voiceovers?",
      "Most AI voice tools run on credits. (Sound familiar?)",
      "So I built my own, with Claude.",
      "Paste your script.",
      "Pick a voice.",
      "Link in the description.",
      "Thanks for watching!",
    ]);
  });

  it("lists what will be skipped", () => {
    const skipped = findCues(SCRIPT).map((c) => c.before);
    expect(skipped).toContain("SFX: cash register");
    expect(skipped).toContain("(B-roll of someone staring at a pricing page)");
    expect(skipped).not.toContain("(Sound familiar?)");
  });

  it("reads everything when skipping is off", () => {
    expect(prepareScript("SFX: cash register\nHello there.", "en-US", "original", 300, [], false).text).toContain("SFX: cash register");
  });
});

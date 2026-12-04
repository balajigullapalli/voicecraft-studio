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

import SN from "./servicenow_short.txt?raw";

describe("structured Shorts scripts (VO / ON SCREEN / TITLE / DESCRIPTION)", () => {
  it("reads only the VO lines, joined into one paragraph per section (same as the PC app)", () => {
    const p = prepareScript(SN, "en-US", "original", 300, [], true);
    expect(p.paragraphs).toEqual([
      "Your catalog flow works when you test it as admin… then FAILS for every real end user. ONE setting causes it.",
      "A user with only snc_internal submits a catalog item from the portal. The flow runs as that user… tries to create the catalog task… and the ACL BLOCKS it.",
      "The flow fails with this error. No task ever reaches the fulfilment group.",
      "The fix: open Workflow Studio… New, Flow, or open your existing flow. Expand additional properties. Find Run as. Default: User who initiates session. Switch it to SYSTEM USER. Build the flow. Done.",
      "Now the flow runs as system… and the task is created for the fulfilment group.",
      "Always test as a real end user, not admin. Follow for more ServiceNow fixes.",
    ]);
  });
});

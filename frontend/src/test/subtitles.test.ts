import { describe, expect, it } from "vitest";
import { buildSrt, splitCues, srtFilename } from "../lib/subtitles";

const sec = (index: number, text: string, duration: number, ends_paragraph = false) => ({
  index, text, paragraph: 0, ends_paragraph, ends_sentence: true, status: "done" as const, attempts: 1, error: "", duration,
});

describe("subtitles", () => {
  it("keeps cues to two short lines", () => {
    const cues = splitCues("word ".repeat(40));
    for (const c of cues) {
      const lines = c.split("\n");
      expect(lines.length).toBeLessThanOrEqual(2);
      lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(42));
    }
    expect(cues.join(" ").replace(/\n/g, " ").split(" ").length).toBe(40);
  });

  it("follows the same lead and pauses as the audio", () => {
    const srt = buildSrt({ config: { language: "en-US", provider: "x", voice: "y", pause_preset: "natural" }, sections: [sec(0, "Hello there.", 1.0, true), sec(1, "Welcome back.", 2.0)] });
    expect(srt).toContain("1\n00:00:00,150 --> 00:00:01,150\nHello there.");
    // 0.15 lead + 1.0 audio + 0.75 paragraph pause = 1.9
    expect(srt).toContain("2\n00:00:01,900 --> 00:00:03,900\nWelcome back.");
  });

  it("names the file after the audio", () => {
    expect(srtFilename("My_Video.mp3")).toBe("My_Video.srt");
  });
});

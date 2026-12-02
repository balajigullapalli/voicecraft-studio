import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";

const provider = {
  id: "kokoro",
  name: "Kokoro-82M",
  description: "Fast",
  license: "Apache-2.0",
  homepage: "https://huggingface.co/hexgrad/Kokoro-82M",
  installed: true,
  install_hint: "",
  status: "not_loaded",
  detail: "",
  capabilities: { speed: true, speed_method: "native", pitch: false, emotion: false, intensity: false, narration_style: false, auto_language: false, voice_cloning: false, max_chunk_chars: 400, sample_rate: 24000, requires_gpu: false },
  languages: ["en-US", "hi-IN"],
  device: "cpu",
  speed: { device: "cpu", realtime_factor: 3, measured: false, label: "Real-time or faster", minutes_for_10_min_audio: 3.3 },
  models: [],
  voices: [
    { id: "af_heart", name: "Heart", gender: "female", language: "en-US", accent: "American", personality: "Warm and natural", description: "Warm", quality: "A", languages: ["en-US"] },
  ],
};
const languages = [
  { code: "en-US", name: "English (US)", native: "English", providers: ["kokoro"], note: "" },
  { code: "te-IN", name: "Telugu", native: "తెలుగు", providers: [], note: "No installed engine speaks Telugu yet." },
];

function mockServer(online = true) {
  const generate = vi.fn();
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!online) throw new TypeError("Failed to fetch");
    const url = String(input);
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    if (url.endsWith("/api/tts/voices")) return json({ providers: [provider] });
    if (url.endsWith("/api/tts/languages")) return json({ languages });
    if (url.endsWith("/api/system")) return json({ hardware: { os: "Windows", cpu: "x", cpu_cores: 8, ram_gb: 16, torch_installed: true, cuda: false, gpu: null }, providers: [provider] });
    if (url.endsWith("/api/tts/generate")) {
      generate(JSON.parse(String(init?.body)));
      return json({ id: "job1", status: "queued", stage: "preparing", stage_index: 1, stages_total: 7, progress: { sections_total: 0, sections_done: 0, percent: null, eta_seconds: null }, error: "", resumable: false, created_at: 0, started_at: null, finished_at: null, duration_seconds: null, outputs: {}, voice_label: "Heart", seed: 1, config: { language: "en-US", provider: "kokoro", voice: "af_heart" }, sections: [] }, 202);
    }
    if (url.includes("/api/tts/jobs/job1")) return json({ id: "job1", status: "running", stage: "generating", stage_index: 3, stages_total: 7, progress: { sections_total: 4, sections_done: 1, percent: 25, eta_seconds: 12 }, error: "", resumable: false, created_at: 0, started_at: 0, finished_at: null, duration_seconds: null, outputs: {}, voice_label: "Heart", seed: 1, config: { language: "en-US", provider: "kokoro", voice: "af_heart" }, sections: [] });
    return json({ detail: "not found" }, 404);
  }) as typeof fetch;
  return { generate };
}

describe("Studio", () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = "";
  });

  it("keeps Convert disabled while the script is empty and enables it with text", async () => {
    mockServer();
    render(<App />);
    const button = await screen.findByTestId("convert");
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Video script"), { target: { value: "   " } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Video script"), { target: { value: "Hello world. This is my script." } });
    expect(button).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Video script"), { target: { value: "" } });
    expect(button).toBeDisabled();
  });

  it("submits the real request and shows real progress", async () => {
    const { generate } = mockServer();
    render(<App />);
    await screen.findByText("Heart", { selector: "span" });
    fireEvent.change(screen.getByLabelText("Video script"), { target: { value: "Welcome back to the channel." } });
    fireEvent.click(screen.getByTestId("convert"));
    await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    expect(generate.mock.calls[0][0]).toMatchObject({ script: "Welcome back to the channel.", language: "en-US", provider: "kokoro", voice: "af_heart", mode: "original" });
    expect(await screen.findByText("25%")).toBeInTheDocument();
  });

  it("explains when the local server is not running", async () => {
    mockServer(false);
    render(<App />);
    expect(await screen.findByText(/Can't reach the VoiceCraft server/)).toBeInTheDocument();
  });

  it("counts words and estimates duration", async () => {
    mockServer();
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Video script"), { target: { value: Array(150).fill("word").join(" ") } });
    expect(screen.getByText("150")).toBeInTheDocument();
    expect(screen.getByText("1 min")).toBeInTheDocument();
  });
});

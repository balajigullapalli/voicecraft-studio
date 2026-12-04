// Human-friendly labels and help text for every control.

export const SPEEDS = [
  { value: 0.8, label: "Very slow", help: "For complex topics or language learners." },
  { value: 0.9, label: "Slow", help: "Relaxed and easy to follow." },
  { value: 1.0, label: "Natural", help: "A normal narrator's pace." },
  { value: 1.1, label: "Slightly fast", help: "Energetic YouTube pacing." },
  { value: 1.2, label: "Fast", help: "Quick recaps and shorts." },
] as const;

export const EMOTIONS = [
  { value: "neutral", label: "Neutral", emoji: "○" },
  { value: "excited", label: "Excited", emoji: "✦" },
  { value: "calm", label: "Calm", emoji: "≈" },
  { value: "serious", label: "Serious", emoji: "■" },
  { value: "curious", label: "Curious", emoji: "?" },
  { value: "inspirational", label: "Inspirational", emoji: "↗" },
  { value: "emotional", label: "Emotional", emoji: "♥" },
  { value: "storytelling", label: "Storytelling", emoji: "❝" },
  { value: "documentary", label: "Documentary", emoji: "◎" },
  { value: "conversational", label: "Conversational", emoji: "…" },
] as const;

export const INTENSITIES = [
  { value: "subtle", label: "Subtle", help: "Understated, like a calm explainer." },
  { value: "balanced", label: "Balanced", help: "Natural expression for most videos." },
  { value: "expressive", label: "Expressive", help: "Lively intonation for storytelling." },
] as const;

export const STYLES = [
  { value: "natural", label: "Natural narrator" },
  { value: "youtube", label: "YouTube presenter" },
  { value: "documentary", label: "Documentary" },
  { value: "audiobook", label: "Audiobook" },
  { value: "explainer", label: "Educational explainer" },
] as const;

export const PAUSES = [
  { value: "short", label: "Short pauses", help: "Tight pacing between sentences and paragraphs." },
  { value: "natural", label: "Natural pauses", help: "Breathing room like a real narrator." },
  { value: "long", label: "Long pauses", help: "Extra space for B-roll and on-screen text." },
] as const;

export const PERSONALITIES = [
  "Warm and natural",
  "Deep cinematic male",
  "Professional narrator",
  "Friendly storyteller",
  "Energetic presenter",
  "Calm and relaxing",
  "Documentary narrator",
  "Emotional storyteller",
  "Conversational voice",
  "Mature professional voice",
  "Soft female narrator",
  "Bright and cheerful female voice",
];

export const CHANGE_LABELS: Record<string, string> = {
  formatting: "Formatting symbols removed",
  "visual cue skipped": "Visual or production cue (not read aloud)",
  "visual column skipped": "Visual column of a script table (only the narration is read)",
  "timestamp skipped": "Timestamp (not read aloud)",
  "video details skipped": "Title, description or tags (not read aloud)",
  "section label skipped": "Section label (not read aloud)",
  "speaker label skipped": "Speaker label (not read aloud)",
  pronunciation: "Your pronunciation list",
  abbreviation: "Abbreviation spoken in full",
  date: "Date written for speech",
  currency: "Money amount written for speech",
  percentage: "Percentage",
  range: "Number range",
  unit: "Unit spelled out",
  symbol: "Symbol spelled out",
  multiplier: "Multiplier",
  "pause (dash to comma)": "Dash turned into a pause",
  "repeated punctuation": "Repeated punctuation",
  spacing: "Spacing",
  "end punctuation": "Full stop added at the end",
};

export const WORDS_PER_MINUTE = 150;

export interface CosmicVoice {
  slug: string;
  name: string;
  gender: "Female" | "Male";
  ageProfile: number;
  timbre: string;
  role: string;
  sampleRate: string;
  badge?: string;
  audioSrc: string;
}

export const COSMIC_VOICES: CosmicVoice[] = [
  {
    slug: "lyra",
    name: "Lyra",
    gender: "Female",
    ageProfile: 23,
    timbre: "Bright, agile, crystal articulation",
    role: "Fast commands & rapid daily triage",
    sampleRate: "48 kHz",
    audioSrc: "/audio/lyra.mp3",
  },
  {
    slug: "nova",
    name: "Nova",
    gender: "Female",
    ageProfile: 29,
    timbre: "Warm studio clarity, natural cadence",
    role: "Default desktop & Phone Remote companion",
    sampleRate: "48 kHz Studio",
    badge: "STUDIO 48KHZ",
    audioSrc: "/audio/nova.mp3",
  },
  {
    slug: "vega",
    name: "Vega",
    gender: "Female",
    ageProfile: 40,
    timbre: "Composed, executive, low-fatigue",
    role: "Deep work, research & long briefings",
    sampleRate: "48 kHz",
    audioSrc: "/audio/vega.mp3",
  },
  {
    slug: "astra",
    name: "Astra",
    gender: "Female",
    ageProfile: 45,
    timbre: "Calm, measured, resonant alto",
    role: "Editorial review & Screen Watcher alerts",
    sampleRate: "48 kHz",
    audioSrc: "/audio/astra.mp3",
  },
  {
    slug: "kael",
    name: "Kael",
    gender: "Male",
    ageProfile: 23,
    timbre: "Crisp, energetic, zero-filler pacing",
    role: "Coding sprints & terminal workflows",
    sampleRate: "48 kHz",
    audioSrc: "/audio/kael.mp3",
  },
  {
    slug: "orion",
    name: "Orion",
    gender: "Male",
    ageProfile: 28,
    timbre: "Balanced, conversational, clear presence",
    role: "Messengers, calendar & quick replies",
    sampleRate: "48 kHz",
    audioSrc: "/audio/orion.mp3",
  },
  {
    slug: "zenith",
    name: "Zenith",
    gender: "Male",
    ageProfile: 34,
    timbre: "Dense studio baritone, expressive dynamics",
    role: "Flagship male voice for complex tasks",
    sampleRate: "48 kHz Studio",
    badge: "STUDIO 48KHZ",
    audioSrc: "/audio/zenith.mp3",
  },
  {
    slug: "vektor",
    name: "Vektor",
    gender: "Male",
    ageProfile: 38,
    timbre: "Focused, dry, surgical precision",
    role: "DevOps, CI builds & system macros",
    sampleRate: "48 kHz",
    audioSrc: "/audio/vektor.mp3",
  },
  {
    slug: "atlas",
    name: "Atlas",
    gender: "Male",
    ageProfile: 40,
    timbre: "Grounded, steady, confident mid-low",
    role: "Multi-task orchestration & status reports",
    sampleRate: "48 kHz",
    audioSrc: "/audio/atlas.mp3",
  },
  {
    slug: "kronos",
    name: "Kronos",
    gender: "Male",
    ageProfile: 45,
    timbre: "Deep, authoritative, unhurried delivery",
    role: "Security gate confirmations & summaries",
    sampleRate: "48 kHz",
    audioSrc: "/audio/kronos.mp3",
  },
  {
    slug: "solon",
    name: "Solon",
    gender: "Male",
    ageProfile: 55,
    timbre: "Velvety bass, calm mentor timbre",
    role: "Long-form reading & evening wrap-ups",
    sampleRate: "48 kHz",
    audioSrc: "/audio/solon.mp3",
  },
];

export const TONE_MODES = [
  {
    id: "polite",
    label: "Polite",
    summary: "Measured, courteous, structured confirmations.",
    example:
      "I found Q4.pdf in Documents and locked Telegram to Alex. Ready to send — say confirm whenever you'd like.",
  },
  {
    id: "direct",
    label: "Direct",
    summary: "Zero fluff. Short, operational, crisp feedback.",
    example:
      "Telegram locked to Alex. Q4.pdf attached. Confirm send?",
  },
  {
    id: "unfiltered",
    label: "Unfiltered",
    summary: "Raw, natural, zero corporate-assistant phrasing.",
    example:
      "Got Q4.pdf queued for Alex on Telegram. Header verified. Give the word and it's gone.",
  },
] as const;

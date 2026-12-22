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
  audioSrcRu: string;
}

export const COSMIC_VOICES: CosmicVoice[] = [
  {
    slug: "lyra",
    name: "Lyra",
    gender: "Female",
    ageProfile: 23,
    timbre: "Bright, agile, crystal articulation",
    role: "Fast commands & rapid daily triage",
    sampleRate: "Studio sample",
    audioSrc: "/audio/lyra-en.mp3",
    audioSrcRu: "/audio/lyra-ru.mp3",
  },
  {
    slug: "nova",
    name: "Nova",
    gender: "Female",
    ageProfile: 29,
    timbre: "Warm studio clarity, natural cadence",
    role: "Default desktop companion",
    sampleRate: "Studio sample",
    badge: "Studio",
    audioSrc: "/audio/nova-en.mp3",
    audioSrcRu: "/audio/nova-ru.mp3",
  },
  {
    slug: "vega",
    name: "Vega",
    gender: "Female",
    ageProfile: 40,
    timbre: "Composed, executive, low-fatigue",
    role: "Deep work, research & long briefings",
    sampleRate: "Studio sample",
    audioSrc: "/audio/vega-en.mp3",
    audioSrcRu: "/audio/vega-ru.mp3",
  },
  {
    slug: "astra",
    name: "Astra",
    gender: "Female",
    ageProfile: 45,
    timbre: "Calm, measured, resonant alto",
    role: "Editorial review & alerts",
    sampleRate: "Studio sample",
    audioSrc: "/audio/astra-en.mp3",
    audioSrcRu: "/audio/astra-ru.mp3",
  },
  {
    slug: "kael",
    name: "Kael",
    gender: "Male",
    ageProfile: 23,
    timbre: "Crisp, energetic, zero-filler pacing",
    role: "Coding sprints & terminal workflows",
    sampleRate: "Studio sample",
    audioSrc: "/audio/kael-en.mp3",
    audioSrcRu: "/audio/kael-ru.mp3",
  },
  {
    slug: "orion",
    name: "Orion",
    gender: "Male",
    ageProfile: 28,
    timbre: "Balanced, conversational, clear presence",
    role: "Quick replies & summaries",
    sampleRate: "Studio sample",
    audioSrc: "/audio/orion-en.mp3",
    audioSrcRu: "/audio/orion-ru.mp3",
  },
  {
    slug: "zenith",
    name: "Zenith",
    gender: "Male",
    ageProfile: 34,
    timbre: "Dense studio baritone, expressive dynamics",
    role: "Flagship male voice for complex tasks",
    sampleRate: "Studio sample",
    badge: "Studio",
    audioSrc: "/audio/zenith-en.mp3",
    audioSrcRu: "/audio/zenith-ru.mp3",
  },
  {
    slug: "atlas",
    name: "Atlas",
    gender: "Male",
    ageProfile: 40,
    timbre: "Grounded, steady, confident mid-low",
    role: "Multi-task orchestration & status reports",
    sampleRate: "Studio sample",
    audioSrc: "/audio/atlas-en.mp3",
    audioSrcRu: "/audio/atlas-ru.mp3",
  },
  {
    slug: "kronos",
    name: "Kronos",
    gender: "Male",
    ageProfile: 45,
    timbre: "Deep, authoritative, unhurried delivery",
    role: "Security gate confirmations & summaries",
    sampleRate: "Studio sample",
    audioSrc: "/audio/kronos-en.mp3",
    audioSrcRu: "/audio/kronos-ru.mp3",
  },
  {
    slug: "solon",
    name: "Solon",
    gender: "Male",
    ageProfile: 55,
    timbre: "Velvety bass, calm mentor timbre",
    role: "Long-form reading & evening wrap-ups",
    sampleRate: "Studio sample",
    audioSrc: "/audio/solon-en.mp3",
    audioSrcRu: "/audio/solon-ru.mp3",
  },
];

export const TONE_MODES = [
  {
    id: "polite",
    label: "Polite",
    summary: "Measured, courteous, structured confirmations.",
    example:
      "I filled in the contact form with your details. Ready to send — confirm whenever you'd like.",
  },
  {
    id: "direct",
    label: "Direct",
    summary: "Zero fluff. Short, operational, crisp feedback.",
    example:
      "Form filled. Three fields. Confirm send?",
  },
  {
    id: "unfiltered",
    label: "Unfiltered",
    summary: "Raw, natural, zero corporate-assistant phrasing.",
    example:
      "Form's filled and good to go. Give the word and it's sent.",
  },
] as const;

export type VoiceLang = "en" | "ru";

export const VOICE_LANG_NOTE =
  "Previews in English and Russian. In the desktop app the cosmic voices use your own OpenAI key; without a key, SayDone speaks through your system voice.";

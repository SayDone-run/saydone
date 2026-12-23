import type { CosmicVoiceProfile, ToneMode } from "./types";

export const COSMIC_VOICES: CosmicVoiceProfile[] = [
  {
    slug: "lyra",
    name: "Lyra",
    gender: "Female",
    ageProfile: 23,
    timbre: "Bright, agile, crystal articulation",
    role: "Fast commands & rapid daily triage",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "nova",
    name: "Nova",
    gender: "Female",
    ageProfile: 29,
    timbre: "Warm studio clarity, natural cadence",
    role: "Default desktop & Phone Remote companion",
    sampleRate: "48 kHz Studio",
    badge: "DEFAULT",
  },
  {
    slug: "vega",
    name: "Vega",
    gender: "Female",
    ageProfile: 40,
    timbre: "Composed, executive, low-fatigue",
    role: "Deep work, research & long briefings",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "astra",
    name: "Astra",
    gender: "Female",
    ageProfile: 45,
    timbre: "Calm, measured, resonant alto",
    role: "Editorial review & Screen Watcher alerts",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "kael",
    name: "Kael",
    gender: "Male",
    ageProfile: 23,
    timbre: "Crisp, energetic, zero-filler pacing",
    role: "Coding sprints & terminal workflows",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "orion",
    name: "Orion",
    gender: "Male",
    ageProfile: 28,
    timbre: "Balanced, conversational, clear presence",
    role: "Messengers, calendar & quick replies",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "zenith",
    name: "Zenith",
    gender: "Male",
    ageProfile: 34,
    timbre: "Dense studio baritone, expressive dynamics",
    role: "Flagship male voice for complex tasks",
    sampleRate: "48 kHz Studio",
    badge: "STUDIO",
  },
  {
    slug: "atlas",
    name: "Atlas",
    gender: "Male",
    ageProfile: 40,
    timbre: "Grounded, steady, confident mid-low",
    role: "Multi-task orchestration & status reports",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "kronos",
    name: "Kronos",
    gender: "Male",
    ageProfile: 45,
    timbre: "Deep, authoritative, unhurried delivery",
    role: "Security gate confirmations & summaries",
    sampleRate: "48 kHz Studio",
  },
  {
    slug: "solon",
    name: "Solon",
    gender: "Male",
    ageProfile: 55,
    timbre: "Velvety bass, calm mentor timbre",
    role: "Long-form reading & evening wrap-ups",
    sampleRate: "48 kHz Studio",
  },
];

export const TONE_MODES: {
  id: ToneMode;
  label: string;
  tagline: string;
  systemPrompt: string;
}[] = [
  {
    id: "polite",
    label: "Polite",
    tagline: "Measured, courteous, structured confirmations.",
    systemPrompt:
      "Respond politely, calmly, and concisely. Always state clearly what was done and ask cleanly before any sensitive action.",
  },
  {
    id: "direct",
    label: "Direct",
    tagline: "Zero filler. Action first, tight status lines.",
    systemPrompt:
      "Be direct, crisp, and economical with words. Skip pleasantries; report actions and outcomes in one or two sharp sentences.",
  },
  {
    id: "unfiltered",
    label: "Unfiltered",
    tagline: "Candid, sharp, human — no corporate stiffness.",
    systemPrompt:
      "Speak naturally and candidly without corporate stiffness or moralizing, while still strictly obeying user safety confirmation gates.",
  },
];

/** Every language the built-in speech model knows. */
const LANGUAGE_CODES =
  "en ru uk de fr es it pl pt ja zh yue ko ar hi tr af am as az ba be bg bn bo br bs ca cs cy da el et eu fa fi fo gl gu ha haw he hr ht hu hy id is jv ka kk km kn la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa ps ro sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tt ur uz vi yi yo".split(
    " ",
  );

function languageLabel(code: string): string {
  const name = (inLanguage: string) => {
    try {
      return new Intl.DisplayNames([inLanguage], { type: "language" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const own = name(code);
  const english = name("en");
  return own === english ? english : `${own} (${english})`;
}

export const SUPPORTED_LANGUAGES = [
  { code: "auto", label: "Auto-detect (99 languages)" },
  ...LANGUAGE_CODES.map((code) => ({ code, label: languageLabel(code) })),
];

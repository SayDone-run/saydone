/**
 * The 18 voices. What each voice suits best is shown on the site and lives in the dictionary
 * (src/i18n/en.ts, `voices.bestFor`), keyed by `slug`.
 */
export interface CosmicVoice {
  slug: VoiceSlug;
  /** A proper name, the same in every language. */
  name: string;
  gender: "Female" | "Male";
  ageProfile: number;
  /** A working note about the voice; it is not shown on the site. */
  timbre: string;
  audioSrc: string;
  audioSrcRu: string;
}

export type VoiceSlug =
  | "mira" | "stella" | "kira" | "aurora" | "elara" | "selena" | "diana" | "carina" | "leo"
  | "max" | "rigel" | "orpheus" | "sirius" | "altair" | "draco" | "regulus" | "antares" | "perseus";

export const COSMIC_VOICES: CosmicVoice[] = [
  {
    slug: "mira",
    name: "Mira",
    gender: "Female",
    ageProfile: 24,
    timbre: "Lively, bright, quick to laugh",
    audioSrc: "/audio/mira-en.mp3",
    audioSrcRu: "/audio/mira-ru.mp3",
  },
  {
    slug: "stella",
    name: "Stella",
    gender: "Female",
    ageProfile: 22,
    timbre: "Cheeky, fast, playful",
    audioSrc: "/audio/stella-en.mp3",
    audioSrcRu: "/audio/stella-ru.mp3",
  },
  {
    slug: "kira",
    name: "Kira",
    gender: "Female",
    ageProfile: 27,
    timbre: "Crisp, confident, precise",
    audioSrc: "/audio/kira-en.mp3",
    audioSrcRu: "/audio/kira-ru.mp3",
  },
  {
    slug: "aurora",
    name: "Aurora",
    gender: "Female",
    ageProfile: 30,
    timbre: "Warm, low, breathy",
    audioSrc: "/audio/aurora-en.mp3",
    audioSrcRu: "/audio/aurora-ru.mp3",
  },
  {
    slug: "elara",
    name: "Elara",
    gender: "Female",
    ageProfile: 34,
    timbre: "Calm, gentle, caring",
    audioSrc: "/audio/elara-en.mp3",
    audioSrcRu: "/audio/elara-ru.mp3",
  },
  {
    slug: "selena",
    name: "Selena",
    gender: "Female",
    ageProfile: 36,
    timbre: "Velvety, late-night radio",
    audioSrc: "/audio/selena-en.mp3",
    audioSrcRu: "/audio/selena-ru.mp3",
  },
  {
    slug: "diana",
    name: "Diana",
    gender: "Female",
    ageProfile: 43,
    timbre: "Strict, firm, executive",
    audioSrc: "/audio/diana-en.mp3",
    audioSrcRu: "/audio/diana-ru.mp3",
  },
  {
    slug: "carina",
    name: "Carina",
    gender: "Female",
    ageProfile: 60,
    timbre: "Mature, warm, wise",
    audioSrc: "/audio/carina-en.mp3",
    audioSrcRu: "/audio/carina-ru.mp3",
  },
  {
    slug: "leo",
    name: "Leo",
    gender: "Male",
    ageProfile: 19,
    timbre: "Light, excited, energetic",
    audioSrc: "/audio/leo-en.mp3",
    audioSrcRu: "/audio/leo-ru.mp3",
  },
  {
    slug: "max",
    name: "Max",
    gender: "Male",
    ageProfile: 25,
    timbre: "Bold, relaxed, street-smart",
    audioSrc: "/audio/max-en.mp3",
    audioSrcRu: "/audio/max-ru.mp3",
  },
  {
    slug: "rigel",
    name: "Rigel",
    gender: "Male",
    ageProfile: 26,
    timbre: "Upbeat, friendly, fast",
    audioSrc: "/audio/rigel-en.mp3",
    audioSrcRu: "/audio/rigel-ru.mp3",
  },
  {
    slug: "orpheus",
    name: "Orpheus",
    gender: "Male",
    ageProfile: 29,
    timbre: "Soft, romantic, tender",
    audioSrc: "/audio/orpheus-en.mp3",
    audioSrcRu: "/audio/orpheus-ru.mp3",
  },
  {
    slug: "sirius",
    name: "Sirius",
    gender: "Male",
    ageProfile: 34,
    timbre: "Velvety, deep, magnetic",
    audioSrc: "/audio/sirius-en.mp3",
    audioSrcRu: "/audio/sirius-ru.mp3",
  },
  {
    slug: "altair",
    name: "Altair",
    gender: "Male",
    ageProfile: 38,
    timbre: "Dry, ironic, witty",
    audioSrc: "/audio/altair-en.mp3",
    audioSrcRu: "/audio/altair-ru.mp3",
  },
  {
    slug: "draco",
    name: "Draco",
    gender: "Male",
    ageProfile: 40,
    timbre: "Rough, gravelly, honest",
    audioSrc: "/audio/draco-en.mp3",
    audioSrcRu: "/audio/draco-ru.mp3",
  },
  {
    slug: "regulus",
    name: "Regulus",
    gender: "Male",
    ageProfile: 40,
    timbre: "Clear, firm, precise",
    audioSrc: "/audio/regulus-en.mp3",
    audioSrcRu: "/audio/regulus-ru.mp3",
  },
  {
    slug: "antares",
    name: "Antares",
    gender: "Male",
    ageProfile: 58,
    timbre: "Seasoned, slow, thoughtful",
    audioSrc: "/audio/antares-en.mp3",
    audioSrcRu: "/audio/antares-ru.mp3",
  },
  {
    slug: "perseus",
    name: "Perseus",
    gender: "Male",
    ageProfile: 60,
    timbre: "Epic bass, trailer narrator",
    audioSrc: "/audio/perseus-en.mp3",
    audioSrcRu: "/audio/perseus-ru.mp3",
  },
];

/** Reply tones; their names and examples are in the dictionary (`voices.tone.modes`). */
export const TONE_IDS = ["polite", "direct", "unfiltered"] as const;

export type ToneId = (typeof TONE_IDS)[number];

/**
 * Languages that have a recorded preview for every voice. English comes first and is the default.
 * Their names are in the dictionary (`voices.previewLanguages`).
 */
export const VOICE_LANGS = ["en", "ru", "zh", "es", "pt", "fr", "de", "ja", "ar"] as const;

export type VoiceLang = (typeof VOICE_LANGS)[number];

/** The preview of a voice in a language. */
export function voiceSample(voice: Pick<CosmicVoice, "slug">, lang: VoiceLang): string {
  return `/audio/${voice.slug}-${lang}.mp3`;
}

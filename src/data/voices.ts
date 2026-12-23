export interface CosmicVoice {
  slug: string;
  name: string;
  gender: "Female" | "Male";
  ageProfile: number;
  timbre: string;
  role: string;
  audioSrc: string;
  audioSrcRu: string;
}

export const COSMIC_VOICES: CosmicVoice[] = [
  {
    slug: "mira",
    name: "Mira",
    gender: "Female",
    ageProfile: 24,
    timbre: "Lively, bright, quick to laugh",
    role: "Everyday tasks and good news",
    audioSrc: "/audio/mira-en.mp3",
    audioSrcRu: "/audio/mira-ru.mp3",
  },
  {
    slug: "stella",
    name: "Stella",
    gender: "Female",
    ageProfile: 22,
    timbre: "Cheeky, fast, playful",
    role: "Rapid commands and short replies",
    audioSrc: "/audio/stella-en.mp3",
    audioSrcRu: "/audio/stella-ru.mp3",
  },
  {
    slug: "kira",
    name: "Kira",
    gender: "Female",
    ageProfile: 27,
    timbre: "Crisp, confident, precise",
    role: "Business calls and task lists",
    audioSrc: "/audio/kira-en.mp3",
    audioSrcRu: "/audio/kira-ru.mp3",
  },
  {
    slug: "aurora",
    name: "Aurora",
    gender: "Female",
    ageProfile: 30,
    timbre: "Warm, low, breathy",
    role: "Evening conversations",
    audioSrc: "/audio/aurora-en.mp3",
    audioSrcRu: "/audio/aurora-ru.mp3",
  },
  {
    slug: "elara",
    name: "Elara",
    gender: "Female",
    ageProfile: 34,
    timbre: "Calm, gentle, caring",
    role: "Focus, rest and long reading",
    audioSrc: "/audio/elara-en.mp3",
    audioSrcRu: "/audio/elara-ru.mp3",
  },
  {
    slug: "selena",
    name: "Selena",
    gender: "Female",
    ageProfile: 36,
    timbre: "Velvety, late-night radio",
    role: "Stories, podcasts and announcements",
    audioSrc: "/audio/selena-en.mp3",
    audioSrcRu: "/audio/selena-ru.mp3",
  },
  {
    slug: "diana",
    name: "Diana",
    gender: "Female",
    ageProfile: 43,
    timbre: "Strict, firm, executive",
    role: "Deadlines and status reports",
    audioSrc: "/audio/diana-en.mp3",
    audioSrcRu: "/audio/diana-ru.mp3",
  },
  {
    slug: "carina",
    name: "Carina",
    gender: "Female",
    ageProfile: 60,
    timbre: "Mature, warm, wise",
    role: "Advice and unhurried reading",
    audioSrc: "/audio/carina-en.mp3",
    audioSrcRu: "/audio/carina-ru.mp3",
  },
  {
    slug: "leo",
    name: "Leo",
    gender: "Male",
    ageProfile: 19,
    timbre: "Light, excited, energetic",
    role: "Games, news and quick tips",
    audioSrc: "/audio/leo-en.mp3",
    audioSrcRu: "/audio/leo-ru.mp3",
  },
  {
    slug: "max",
    name: "Max",
    gender: "Male",
    ageProfile: 25,
    timbre: "Bold, relaxed, street-smart",
    role: "Casual chat and quick fixes",
    audioSrc: "/audio/max-en.mp3",
    audioSrcRu: "/audio/max-ru.mp3",
  },
  {
    slug: "rigel",
    name: "Rigel",
    gender: "Male",
    ageProfile: 26,
    timbre: "Upbeat, friendly, fast",
    role: "Multi-step tasks",
    audioSrc: "/audio/rigel-en.mp3",
    audioSrcRu: "/audio/rigel-ru.mp3",
  },
  {
    slug: "orpheus",
    name: "Orpheus",
    gender: "Male",
    ageProfile: 29,
    timbre: "Soft, romantic, tender",
    role: "Quiet evenings and personal notes",
    audioSrc: "/audio/orpheus-en.mp3",
    audioSrcRu: "/audio/orpheus-ru.mp3",
  },
  {
    slug: "sirius",
    name: "Sirius",
    gender: "Male",
    ageProfile: 34,
    timbre: "Velvety, deep, magnetic",
    role: "Briefings and long answers",
    audioSrc: "/audio/sirius-en.mp3",
    audioSrcRu: "/audio/sirius-ru.mp3",
  },
  {
    slug: "altair",
    name: "Altair",
    gender: "Male",
    ageProfile: 38,
    timbre: "Dry, ironic, witty",
    role: "Mail and daily summaries",
    audioSrc: "/audio/altair-en.mp3",
    audioSrcRu: "/audio/altair-ru.mp3",
  },
  {
    slug: "draco",
    name: "Draco",
    gender: "Male",
    ageProfile: 40,
    timbre: "Rough, gravelly, honest",
    role: "Straight answers without padding",
    audioSrc: "/audio/draco-en.mp3",
    audioSrcRu: "/audio/draco-ru.mp3",
  },
  {
    slug: "regulus",
    name: "Regulus",
    gender: "Male",
    ageProfile: 40,
    timbre: "Clear, firm, precise",
    role: "Alerts and urgent steps",
    audioSrc: "/audio/regulus-en.mp3",
    audioSrcRu: "/audio/regulus-ru.mp3",
  },
  {
    slug: "antares",
    name: "Antares",
    gender: "Male",
    ageProfile: 58,
    timbre: "Seasoned, slow, thoughtful",
    role: "Archives, history and reading",
    audioSrc: "/audio/antares-en.mp3",
    audioSrcRu: "/audio/antares-ru.mp3",
  },
  {
    slug: "perseus",
    name: "Perseus",
    gender: "Male",
    ageProfile: 60,
    timbre: "Epic bass, trailer narrator",
    role: "Trailers, intros and big moments",
    audioSrc: "/audio/perseus-en.mp3",
    audioSrcRu: "/audio/perseus-ru.mp3",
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

/** Languages that have a recorded preview for every voice. English comes first and is the default. */
export const VOICE_LANGS = [
  { code: "en", name: "English" },
  { code: "ru", name: "Русский · Russian" },
  { code: "zh", name: "中文 · Chinese" },
  { code: "es", name: "Español · Spanish" },
  { code: "pt", name: "Português · Portuguese" },
  { code: "fr", name: "Français · French" },
  { code: "de", name: "Deutsch · German" },
  { code: "ja", name: "日本語 · Japanese" },
  { code: "ar", name: "العربية · Arabic" },
] as const;

export type VoiceLang = (typeof VOICE_LANGS)[number]["code"];

/** The preview of a voice in a language. */
export function voiceSample(voice: Pick<CosmicVoice, "slug">, lang: VoiceLang): string {
  return `/audio/${voice.slug}-${lang}.mp3`;
}

export const VOICE_LANG_NOTE =
  "In English and Russian each preview goes from a normal voice to strong emotion and then to a quiet voice or whisper. In the other languages the voice says a short greeting. These are AI-generated voices of fictional people.";

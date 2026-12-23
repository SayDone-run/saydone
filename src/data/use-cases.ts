import type { FeatureId } from "./features";

/**
 * The use-case pages: their addresses and which features they describe.
 * The texts are in the dictionary (src/i18n/en.ts, `useCases`), with the highlights and workflow
 * steps in the same order as the lists here.
 */
export interface UseCasePage {
  slug: UseCaseSlug;
  /** When set, the whole page describes a feature that may not be available yet. */
  feature?: FeatureId;
  /** One entry per highlight card: the feature it waits for, or null. */
  highlights: (FeatureId | null)[];
  /** One entry per workflow step. */
  workflow: { step: string; soon?: FeatureId }[];
}

export const USE_CASE_SLUGS = [
  "mac-voice-control",
  "windows-voice-control",
  "phone-remote",
  "messengers",
  "local-ollama-voice-ai",
] as const;

export type UseCaseSlug = (typeof USE_CASE_SLUGS)[number];

export function isUseCaseSlug(x: string): x is UseCaseSlug {
  return (USE_CASE_SLUGS as readonly string[]).includes(x);
}

export const USE_CASES: Record<UseCaseSlug, UseCasePage> = {
  "mac-voice-control": {
    slug: "mac-voice-control",
    highlights: [null, "nativeAppControl", null],
    workflow: [{ step: "01" }, { step: "02" }, { step: "03", soon: "screenWatcher" }],
  },
  "windows-voice-control": {
    slug: "windows-voice-control",
    highlights: [null, "nativeAppControl", null],
    workflow: [{ step: "01" }, { step: "02" }, { step: "03", soon: "nativeAppControl" }],
  },
  "phone-remote": {
    slug: "phone-remote",
    feature: "android",
    highlights: ["android", "android", "android"],
    workflow: [
      { step: "01", soon: "android" },
      { step: "02", soon: "android" },
    ],
  },
  messengers: {
    slug: "messengers",
    feature: "messengers",
    highlights: ["messengers", null, "messengers"],
    workflow: [
      { step: "01", soon: "messengers" },
      { step: "02", soon: "messengers" },
    ],
  },
  "local-ollama-voice-ai": {
    slug: "local-ollama-voice-ai",
    highlights: [null, null, "offlineSpeech"],
    workflow: [{ step: "01" }, { step: "02" }],
  },
};

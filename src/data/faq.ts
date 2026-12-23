/**
 * The category of each question on the FAQ page, in the order of `faq.items` in the dictionary
 * (src/i18n/en.ts). The questions and answers themselves are there.
 */
export type FaqCategory = "general" | "security" | "models" | "voices";

export const FAQ_CATEGORIES: FaqCategory[] = [
  "general",
  "general",
  "general",
  "general",
  "security",
  "security",
  "security",
  "models",
  "voices",
  "voices",
];

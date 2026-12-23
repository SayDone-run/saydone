import { SITE } from "@/data/site";

export interface LocaleInfo {
  /** URL segment and dictionary file name. */
  code: string;
  /** The language's own name, shown in the language switcher. */
  name: string;
  /** Value of <html lang> and of hreflang. */
  htmlLang: string;
  dir: "ltr" | "rtl";
  /** Open Graph locale. */
  ogLocale: string;
}

export const DEFAULT_LOCALE = "en";

export const LOCALES = [
  { code: "en", name: "English", htmlLang: "en", dir: "ltr", ogLocale: "en_US" },
  { code: "ru", name: "Русский", htmlLang: "ru", dir: "ltr", ogLocale: "ru_RU" },
  { code: "uk", name: "Українська", htmlLang: "uk", dir: "ltr", ogLocale: "uk_UA" },
  { code: "es", name: "Español", htmlLang: "es", dir: "ltr", ogLocale: "es_ES" },
  { code: "fr", name: "Français", htmlLang: "fr", dir: "ltr", ogLocale: "fr_FR" },
  { code: "de", name: "Deutsch", htmlLang: "de", dir: "ltr", ogLocale: "de_DE" },
  { code: "pt", name: "Português", htmlLang: "pt-BR", dir: "ltr", ogLocale: "pt_BR" },
  { code: "it", name: "Italiano", htmlLang: "it", dir: "ltr", ogLocale: "it_IT" },
  { code: "pl", name: "Polski", htmlLang: "pl", dir: "ltr", ogLocale: "pl_PL" },
  { code: "nl", name: "Nederlands", htmlLang: "nl", dir: "ltr", ogLocale: "nl_NL" },
  { code: "el", name: "Ελληνικά", htmlLang: "el", dir: "ltr", ogLocale: "el_GR" },
  { code: "sq", name: "Shqip", htmlLang: "sq", dir: "ltr", ogLocale: "sq_AL" },
  { code: "ro", name: "Română", htmlLang: "ro", dir: "ltr", ogLocale: "ro_RO" },
  { code: "tr", name: "Türkçe", htmlLang: "tr", dir: "ltr", ogLocale: "tr_TR" },
  { code: "ar", name: "العربية", htmlLang: "ar", dir: "rtl", ogLocale: "ar_AR" },
  { code: "zh", name: "中文", htmlLang: "zh-Hans", dir: "ltr", ogLocale: "zh_CN" },
  { code: "ja", name: "日本語", htmlLang: "ja", dir: "ltr", ogLocale: "ja_JP" },
  { code: "ko", name: "한국어", htmlLang: "ko", dir: "ltr", ogLocale: "ko_KR" },
  { code: "hi", name: "हिन्दी", htmlLang: "hi", dir: "ltr", ogLocale: "hi_IN" },
  { code: "id", name: "Bahasa Indonesia", htmlLang: "id", dir: "ltr", ogLocale: "id_ID" },
] as const satisfies readonly LocaleInfo[];

export type Locale = (typeof LOCALES)[number]["code"];

export const LOCALE_CODES: readonly Locale[] = LOCALES.map((l) => l.code);

/** Every language except English: these live under /<code>/. */
export const OTHER_LOCALES: readonly Locale[] = LOCALE_CODES.filter((c) => c !== DEFAULT_LOCALE);

export function isLocale(x: unknown): x is Locale {
  return typeof x === "string" && (LOCALE_CODES as readonly string[]).includes(x);
}

export function localeInfo(locale: Locale): LocaleInfo {
  return LOCALES.find((l) => l.code === locale) ?? LOCALES[0];
}

/**
 * The address of a page in a language, always ending with a slash.
 * English keeps the short addresses ("/", "/voices/"); the others sit under their code ("/ru/", "/ru/voices/").
 * `path` is the page without a language: "", "voices", "use-cases/messengers".
 */
export function localePath(locale: Locale, path = ""): string {
  const clean = path.replace(/^\/+|\/+$/g, "");
  const prefix = locale === DEFAULT_LOCALE ? "" : `${locale}/`;
  return `/${prefix}${clean ? `${clean}/` : ""}`;
}

/** The full address of a page in a language, with the site's domain. */
export function absoluteUrl(locale: Locale, path = ""): string {
  return `${SITE.url}${localePath(locale, path)}`;
}

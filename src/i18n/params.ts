import { notFound } from "next/navigation";
import { OTHER_LOCALES, isLocale, DEFAULT_LOCALE, type Locale } from "./config";

/** The languages that live under /<code>/: every language except English. */
export function langParams(): { lang: string }[] {
  return OTHER_LOCALES.map((lang) => ({ lang }));
}

/** The language of a /<code>/ address; anything else is a page that does not exist. */
export function toLocale(lang: string): Locale {
  if (!isLocale(lang) || lang === DEFAULT_LOCALE) notFound();
  return lang;
}

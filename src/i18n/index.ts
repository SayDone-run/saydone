/**
 * Dictionaries for server components only: this file pulls in every language, so a component
 * marked "use client" must never import it. Give client components the strings they need as props.
 */
import { en, type Dict } from "./en";
import { DEFAULT_LOCALE, type Locale } from "./config";
import ru from "./dictionaries/ru.json";
import uk from "./dictionaries/uk.json";
import es from "./dictionaries/es.json";
import fr from "./dictionaries/fr.json";
import de from "./dictionaries/de.json";
import pt from "./dictionaries/pt.json";
import it from "./dictionaries/it.json";
import pl from "./dictionaries/pl.json";
import nl from "./dictionaries/nl.json";
import el from "./dictionaries/el.json";
import sq from "./dictionaries/sq.json";
import ro from "./dictionaries/ro.json";
import tr from "./dictionaries/tr.json";
import ar from "./dictionaries/ar.json";
import zh from "./dictionaries/zh.json";
import ja from "./dictionaries/ja.json";
import ko from "./dictionaries/ko.json";
import hi from "./dictionaries/hi.json";
import id from "./dictionaries/id.json";

export type { Dict } from "./en";

const TRANSLATIONS: Record<Exclude<Locale, typeof DEFAULT_LOCALE>, unknown> = {
  ru, uk, es, fr, de, pt, it, pl, nl, el, sq, ro, tr, ar, zh, ja, ko, hi, id,
};

function isPlainObject(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

/**
 * Lays a translation over the English text. A key the translation does not have, or has in the wrong
 * shape, keeps the English text. A list is taken from the translation only when it has the same number
 * of items as the English one; inside such a list every item is merged the same way.
 */
function merge<T>(base: T, over: unknown): T {
  if (typeof base === "string") {
    return (typeof over === "string" && over.trim() !== "" ? over : base) as T;
  }
  if (Array.isArray(base)) {
    if (!Array.isArray(over) || over.length !== base.length) return base;
    return base.map((item, i) => merge(item, over[i])) as T;
  }
  if (isPlainObject(base)) {
    if (!isPlainObject(over)) return base;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(base)) out[key] = merge(base[key], over[key]);
    return out as T;
  }
  return base;
}

const cache = new Map<Locale, Dict>();

/** All texts of the site in one language; whatever is not translated yet comes back in English. */
export function getDict(locale: Locale): Dict {
  if (locale === DEFAULT_LOCALE) return en;
  let dict = cache.get(locale);
  if (!dict) {
    dict = merge(en, TRANSLATIONS[locale]);
    cache.set(locale, dict);
  }
  return dict;
}

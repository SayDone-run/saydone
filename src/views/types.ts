import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/en";

/** What every page body gets: the language and all its texts. */
export interface ViewProps {
  locale: Locale;
  dict: Dict;
}

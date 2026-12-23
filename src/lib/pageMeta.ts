import type { Metadata } from "next";
import { SITE } from "@/data/site";
import { DEFAULT_LOCALE, LOCALES, absoluteUrl, localeInfo, type Locale } from "@/i18n/config";
import { getDict } from "@/i18n";

type LanguageUrls = NonNullable<NonNullable<Metadata["alternates"]>["languages"]>;

/**
 * The address of one page in every language, for `hreflang`: search engines use it to show each
 * visitor the page in their language. "x-default" is the page for everyone else: the English one.
 * `path` is the page without a language: "", "voices", "use-cases/messengers".
 */
export function languageUrls(path: string): Record<string, string> {
  const urls: Record<string, string> = {};
  for (const l of LOCALES) urls[l.htmlLang] = absoluteUrl(l.code, path);
  urls["x-default"] = absoluteUrl(DEFAULT_LOCALE, path);
  return urls;
}

/** Tags shared by every page of one language: the base address, the title pattern, keywords, robots. */
export function rootMeta(locale: Locale): Metadata {
  const dict = getDict(locale);
  return {
    metadataBase: new URL(SITE.url),
    title: {
      default: dict.meta.siteTitle,
      template: `%s | ${SITE.name}`,
    },
    description: dict.meta.description,
    keywords: dict.meta.keywords,
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
      },
    },
  };
}

/**
 * One page's search and sharing tags in one language. Every page names its own address, title and
 * summary, and lists the same page in the other languages: without this a shared link to any page
 * showed the home page's card, and search engines could not tell the translations apart.
 */
export function pageMeta(
  locale: Locale,
  {
    title,
    description,
    path,
    absoluteTitle = false,
  }: {
    title: string;
    description: string;
    /** The page without a language: "", "voices", "use-cases/messengers". */
    path: string;
    /** The title is used as written, without " | SayDone" after it (the home page). */
    absoluteTitle?: boolean;
  },
): Metadata {
  const dict = getDict(locale);
  const info = localeInfo(locale);
  const url = absoluteUrl(locale, path);
  const full = absoluteTitle ? title : `${title} | ${SITE.name}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: url, languages: languageUrls(path) as LanguageUrls },
    openGraph: {
      type: "website",
      url,
      siteName: SITE.name,
      title: full,
      description,
      locale: info.ogLocale,
      alternateLocale: LOCALES.filter((l) => l.code !== locale).map((l) => l.ogLocale),
      images: [{ url: SITE.ogImage, width: 1200, height: 630, alt: dict.meta.ogImageAlt }],
    },
    twitter: { card: "summary_large_image", title: full, description, images: [SITE.ogImage] },
  };
}

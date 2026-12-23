import type { MetadataRoute } from "next";
export const dynamic = "force-static";
import { CORE_PAGES } from "@/data/site";
import { USE_CASE_SLUGS } from "@/data/use-cases";
import { LOCALES, absoluteUrl } from "@/i18n/config";
import { languageUrls } from "@/lib/pageMeta";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const pages = [
    ...CORE_PAGES,
    ...USE_CASE_SLUGS.map((slug) => ({ path: `use-cases/${slug}`, priority: 0.85 })),
  ];

  // One entry per page per language; each lists the same page in every language (hreflang).
  // Addresses end with a slash, as the pages themselves are served: without it every entry was a redirect.
  return pages.flatMap((page) => {
    const languages = languageUrls(page.path);
    return LOCALES.map((l) => ({
      url: absoluteUrl(l.code, page.path),
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: page.priority,
      alternates: { languages },
    }));
  });
}

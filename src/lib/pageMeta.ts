import type { Metadata } from "next";
import { SITE } from "@/data/site";

/**
 * One page's search and sharing tags. Every page names its own address, title and summary:
 * without this a shared link to any page showed the home page's card.
 */
export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = `${SITE.url}${path}/`;
  const full = `${title} | ${SITE.name}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      siteName: SITE.name,
      title: full,
      description,
      images: [{ url: SITE.ogImage, width: 1200, height: 630, alt: "SayDone — Voice Operating Layer" }],
    },
    twitter: { card: "summary_large_image", title: full, description, images: [SITE.ogImage] },
  };
}

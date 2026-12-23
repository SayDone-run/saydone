import type { MetadataRoute } from "next";
export const dynamic = "force-static";
import { SITE } from "@/data/site";
import { USE_CASES } from "@/data/use-cases";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const coreRoutes = [
    { path: "", priority: 1.0 },
    { path: "/download", priority: 0.9 },
    { path: "/voices", priority: 0.9 },
    { path: "/docs", priority: 0.85 },
    { path: "/security", priority: 0.85 },
    { path: "/faq", priority: 0.8 },
    { path: "/changelog", priority: 0.7 },
  ];
  const useCaseRoutes = Object.keys(USE_CASES).map((slug) => ({
    path: `/use-cases/${slug}`,
    priority: 0.85,
  }));

  return [...coreRoutes, ...useCaseRoutes].map((route) => ({
    // Addresses end with a slash, as the pages themselves are served: without it every entry was a redirect.
    url: `${SITE.url}${route.path}/`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: route.priority,
  }));
}
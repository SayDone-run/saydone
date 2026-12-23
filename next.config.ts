import type { NextConfig } from "next";
import published from "./src/i18n/published.json";

// The pages under /<code>/ are files named *.lang.tsx. They are part of the site only when a language
// besides English is live: a static site cannot be built from a language folder with no languages in it.
const otherLanguages = process.env.SAYDONE_ALL_LOCALES === "1" || (published as string[]).some((c) => c !== "en");

const rawBase = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim();
const basePath = rawBase && rawBase !== "/" ? rawBase.replace(/\/+$/, "") : "";

const nextConfig: NextConfig = {
  output: "export",
  pageExtensions: otherLanguages ? ["lang.tsx", "tsx", "ts"] : ["tsx", "ts"],
  ...(basePath ? { basePath, assetPrefix: `${basePath}/` } : {}),
  images: { unoptimized: true },
  trailingSlash: true,
  poweredByHeader: false,
};

export default nextConfig;

/** Addresses and facts about the site that are the same in every language. All texts live in src/i18n. */
export const SITE = {
  name: "SayDone",
  domain: "saydone.run",
  url: "https://saydone.run",
  githubUrl: "https://github.com/SayDone-run/saydone",
  releasesUrl: "https://github.com/SayDone-run/saydone/releases",
  issuesUrl: "https://github.com/SayDone-run/saydone/issues",
  licenseUrl: "https://github.com/SayDone-run/saydone/blob/main/LICENSE",
  xUrl: "https://x.com/SayDoneRun",
  redditUrl: "https://www.reddit.com/user/saydonerun/",
  hnUrl: "https://news.ycombinator.com/user?id=saydonerun",
  author: "Viacheslav",
  logo: "https://saydone.run/assets/logo-dot-orbit-mark.png",
  version: "0.1.1-preview",
  ogImage: "https://saydone.run/assets/chrome-prism-banner.png",
} as const;

/** Every page of the site, without a language: the sitemap and the language links are built from this. */
export const CORE_PAGES = [
  { path: "", priority: 1.0 },
  { path: "download", priority: 0.9 },
  { path: "voices", priority: 0.9 },
  { path: "docs", priority: 0.85 },
  { path: "security", priority: 0.85 },
  { path: "faq", priority: 0.8 },
  { path: "changelog", priority: 0.7 },
] as const;

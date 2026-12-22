import type { InstantCommandMatch, InstantCommandResult } from "../../shared/types";
import type { CdpBrowserEngine } from "../browser/cdpEngine";
import type { DryRunController } from "./dryRun";

const KNOWN_SITES: Record<string, { name: string; url: string }> = {
  google: { name: "Google", url: "https://www.google.com" },
  "гугл": { name: "Google", url: "https://www.google.com" },
  youtube: { name: "YouTube", url: "https://www.youtube.com" },
  "ютуб": { name: "YouTube", url: "https://www.youtube.com" },
  "ютьюб": { name: "YouTube", url: "https://www.youtube.com" },
  wikipedia: { name: "Wikipedia", url: "https://www.wikipedia.org" },
  wiki: { name: "Wikipedia", url: "https://www.wikipedia.org" },
  "википедия": { name: "Wikipedia", url: "https://ru.wikipedia.org" },
  "википедию": { name: "Wikipedia", url: "https://ru.wikipedia.org" },
  "вики": { name: "Wikipedia", url: "https://ru.wikipedia.org" },
  github: { name: "GitHub", url: "https://github.com" },
  "гитхаб": { name: "GitHub", url: "https://github.com" },
  reddit: { name: "Reddit", url: "https://www.reddit.com" },
  "реддит": { name: "Reddit", url: "https://www.reddit.com" },
  gmail: { name: "Gmail", url: "https://mail.google.com" },
  "гмейл": { name: "Gmail", url: "https://mail.google.com" },
  "джимейл": { name: "Gmail", url: "https://mail.google.com" },
  "google docs": { name: "Google Docs", url: "https://docs.google.com" },
  docs: { name: "Google Docs", url: "https://docs.google.com" },
  "google maps": { name: "Google Maps", url: "https://maps.google.com" },
  maps: { name: "Google Maps", url: "https://maps.google.com" },
  "карты": { name: "Google Maps", url: "https://maps.google.com" },
  calendar: { name: "Google Calendar", url: "https://calendar.google.com" },
  "календарь": { name: "Google Calendar", url: "https://calendar.google.com" },
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com" },
  stackoverflow: { name: "Stack Overflow", url: "https://stackoverflow.com" },
  "stack overflow": { name: "Stack Overflow", url: "https://stackoverflow.com" },
  "hacker news": { name: "Hacker News", url: "https://news.ycombinator.com" },
  hn: { name: "Hacker News", url: "https://news.ycombinator.com" },
  notion: { name: "Notion", url: "https://www.notion.so" },
  figma: { name: "Figma", url: "https://www.figma.com" },
  "фигма": { name: "Figma", url: "https://www.figma.com" },
  "фигму": { name: "Figma", url: "https://www.figma.com" },
  spotify: { name: "Spotify", url: "https://open.spotify.com" },
  "спотифай": { name: "Spotify", url: "https://open.spotify.com" },
  netflix: { name: "Netflix", url: "https://www.netflix.com" },
  "нетфликс": { name: "Netflix", url: "https://www.netflix.com" },
  amazon: { name: "Amazon", url: "https://www.amazon.com" },
  "амазон": { name: "Amazon", url: "https://www.amazon.com" },
  example: { name: "Example", url: "https://example.com" },
  "example.com": { name: "Example", url: "https://example.com" },
};

function normalizeInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_EXACT = new Set([
  "stop",
  "cancel",
  "abort",
  "halt",
  "stop now",
  "стоп",
  "отмена",
  "останови",
  "остановись",
  "хватит",
  "прерви",
]);

const SCROLL_DOWN_EXACT = new Set([
  "scroll down",
  "page down",
  "scroll",
  "прокрути вниз",
  "прокрутить вниз",
  "листай вниз",
  "пролистай вниз",
  "скролл вниз",
  "вниз",
]);

const SCROLL_UP_EXACT = new Set([
  "scroll up",
  "page up",
  "прокрути вверх",
  "прокрутить вверх",
  "листай вверх",
  "пролистай вверх",
  "скролл вверх",
  "вверх",
]);

const SCROLL_TOP_EXACT = new Set([
  "scroll to top",
  "scroll top",
  "go to top",
  "top of page",
  "в самый верх",
  "наверх",
  "в начало страницы",
  "прокрути вверх до конца",
  "прокрути в самый верх",
]);

const SCROLL_BOTTOM_EXACT = new Set([
  "scroll to bottom",
  "scroll bottom",
  "go to bottom",
  "bottom of page",
  "в самый низ",
  "в конец страницы",
  "прокрути вниз до конца",
  "прокрути в самый низ",
]);

const BACK_EXACT = new Set([
  "back",
  "go back",
  "navigate back",
  "previous page",
  "назад",
  "вернись назад",
  "предыдущая страница",
  "вернуться назад",
]);

const RELOAD_EXACT = new Set([
  "reload",
  "refresh",
  "reload page",
  "refresh page",
  "reload the page",
  "refresh the page",
  "обнови",
  "обновить",
  "обнови страницу",
  "обновить страницу",
  "перезагрузи",
  "перезагрузить",
  "перезагрузи страницу",
  "перезагрузить страницу",
]);

const CLOSE_TAB_EXACT = new Set([
  "close tab",
  "close this tab",
  "close the tab",
  "close current tab",
  "закрой вкладку",
  "закрыть вкладку",
  "закрой эту вкладку",
  "закрыть эту вкладку",
]);

const OPEN_TAB_EXACT = new Set([
  "open tab",
  "new tab",
  "open new tab",
  "open a new tab",
  "открой вкладку",
  "открыть вкладку",
  "новая вкладка",
  "открой новую вкладку",
  "открыть новую вкладку",
]);

/**
 * Exact-intent parser for instant local commands (EN & RU).
 * Anything longer, compound, or ambiguous returns null so it goes to the model.
 */
export function parseInstantCommand(rawText: string): InstantCommandMatch | null {
  const text = normalizeInput(rawText);
  if (!text || text.length > 48) return null;

  // Reject compound / multi-clause utterances outright
  if (/[,;]|\b(and|then|after|also|search|find|click|type|write|send)\b/i.test(text)) {
    return null;
  }
  if (/(?:^|\s)(и|потом|затем|найди|нажми|введи|напиши|отправь)(?:\s|$)/iu.test(text)) {
    return null;
  }

  if (STOP_EXACT.has(text)) {
    return { kind: "stop", raw: rawText };
  }
  if (SCROLL_DOWN_EXACT.has(text)) {
    return { kind: "scroll", direction: "down", raw: rawText };
  }
  if (SCROLL_UP_EXACT.has(text)) {
    return { kind: "scroll", direction: "up", raw: rawText };
  }
  if (SCROLL_TOP_EXACT.has(text)) {
    return { kind: "scroll", direction: "top", raw: rawText };
  }
  if (SCROLL_BOTTOM_EXACT.has(text)) {
    return { kind: "scroll", direction: "bottom", raw: rawText };
  }
  if (BACK_EXACT.has(text)) {
    return { kind: "back", raw: rawText };
  }
  if (RELOAD_EXACT.has(text)) {
    return { kind: "reload", raw: rawText };
  }
  if (CLOSE_TAB_EXACT.has(text)) {
    return { kind: "close_tab", raw: rawText };
  }
  if (OPEN_TAB_EXACT.has(text)) {
    return { kind: "open_tab", raw: rawText };
  }

  // Exact "open <known site>" or "открой <known site>"
  const openEn = /^(?:open|go to)\s+(.+)$/i.exec(text);
  const openRu = /^(?:открой|открыть|перейди на)\s+(.+)$/iu.exec(text);
  const siteKey = (openEn?.[1] ?? openRu?.[1] ?? "").trim();
  if (siteKey && KNOWN_SITES[siteKey]) {
    const site = KNOWN_SITES[siteKey];
    return {
      kind: "open_site",
      siteName: site.name,
      url: site.url,
      raw: rawText,
    };
  }

  return null;
}

export interface InstantCommandDeps {
  browserEngine: CdpBrowserEngine;
  dryRunController?: DryRunController;
  onStop: () => Promise<void> | void;
}

export async function executeInstantCommand(
  match: InstantCommandMatch,
  deps: InstantCommandDeps,
): Promise<InstantCommandResult> {
  const t0 = performance.now();

  if (match.kind === "stop") {
    await deps.onStop();
    return {
      matched: true,
      kind: "stop",
      reply: "Stopped.",
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: false,
    };
  }

  const isDryRun = Boolean(deps.dryRunController?.isEnabled());

  if (match.kind === "scroll") {
    const dir = match.direction ?? "down";
    await deps.browserEngine.scroll(dir);
    return {
      matched: true,
      kind: "scroll",
      reply: `Scrolled ${dir}.`,
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: isDryRun,
    };
  }

  if (isDryRun) {
    const desc =
      match.kind === "back"
        ? "go back"
        : match.kind === "reload"
          ? "reload page"
          : match.kind === "close_tab"
            ? "close current tab"
            : match.kind === "open_tab"
              ? "open a new tab"
              : `open ${match.siteName ?? match.url}`;
    return {
      matched: true,
      kind: match.kind,
      reply: `Dry run: would ${desc} (no change performed).`,
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: true,
    };
  }

  if (match.kind === "back") {
    const res = await deps.browserEngine.goBack();
    return {
      matched: true,
      kind: "back",
      reply: res.navigated ? "Went back." : "Already at the first page in this tab.",
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: false,
    };
  }

  if (match.kind === "reload") {
    await deps.browserEngine.reload();
    return {
      matched: true,
      kind: "reload",
      reply: "Reloaded page.",
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: false,
    };
  }

  if (match.kind === "close_tab") {
    await deps.browserEngine.closeTab();
    return {
      matched: true,
      kind: "close_tab",
      reply: "Closed tab.",
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: false,
    };
  }

  if (match.kind === "open_tab") {
    await deps.browserEngine.openTab();
    return {
      matched: true,
      kind: "open_tab",
      reply: "Opened a new tab.",
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: false,
    };
  }

  if (match.kind === "open_site" && match.url) {
    await deps.browserEngine.navigate(match.url);
    return {
      matched: true,
      kind: "open_site",
      reply: `Opened ${match.siteName ?? match.url}.`,
      latencyMs: Math.max(0, Math.round(performance.now() - t0)),
      dryRun: false,
    };
  }

  return {
    matched: false,
    kind: match.kind,
    reply: "",
    latencyMs: Math.max(0, Math.round(performance.now() - t0)),
    dryRun: false,
  };
}

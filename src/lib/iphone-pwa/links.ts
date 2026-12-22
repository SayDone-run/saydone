/**
 * SayDone iPhone PWA — Documented URL generators only.
 *
 * References verified against official documentation:
 * - Apple Maps (Unified Maps URLs, iOS 18.4+):
 *   https://developer.apple.com/documentation/mapkit/adopting-unified-maps-urls
 *   https://maps.apple.com/directions?destination=...&mode=driving|walking|transit|cycling
 *   https://maps.apple.com/search?query=...
 * - Google Maps URLs (API v1, universal HTTPS):
 *   https://developers.google.com/maps/documentation/urls/get-started
 *   https://www.google.com/maps/dir/?api=1&destination=...&travelmode=...&dir_action=navigate
 *   https://www.google.com/maps/search/?api=1&query=...
 * - Waze Deep Links (universal HTTPS):
 *   https://developers.google.com/waze/deeplinks
 *   https://waze.com/ul?q=...&navigate=yes
 *   https://waze.com/ul?favorite=home|work&navigate=yes
 * - Apple Shortcuts URL scheme & x-callback-url:
 *   https://support.apple.com/en-gb/guide/shortcuts/apd624386f42/ios
 *   https://support.apple.com/en-gb/guide/shortcuts/apdcd7f20a6f/ios
 * - Phone / SMS / Mail: tel:, sms:, mailto: (Apple URL Scheme Reference / RFC 3966 / RFC 6068)
 * - WhatsApp Click to Chat: https://wa.me/
 * - Telegram universal links: https://t.me/
 */
import type { ActionLink, Lang, MapProvider, TravelMode } from "./types.ts";

export function sanitizePhone(raw: string): string {
  const cleaned = String(raw || "").replace(/[^\d+]/g, "");
  // Keep leading + only if present at start
  return cleaned.startsWith("+")
    ? "+" + cleaned.slice(1).replace(/\+/g, "")
    : cleaned.replace(/\+/g, "");
}

export function buildAppleMapsRouteUrl(destination: string, mode: TravelMode = "driving"): string {
  const params = new URLSearchParams({
    destination: destination.trim(),
    mode,
  });
  return `https://maps.apple.com/directions?${params.toString()}`;
}

export function buildAppleMapsSearchUrl(query: string): string {
  const params = new URLSearchParams({ query: query.trim() });
  return `https://maps.apple.com/search?${params.toString()}`;
}

export function buildGoogleMapsRouteUrl(destination: string, mode: TravelMode = "driving"): string {
  const travelmode = mode === "cycling" ? "bicycling" : mode;
  const params = new URLSearchParams({
    api: "1",
    destination: destination.trim(),
    travelmode,
    dir_action: "navigate",
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsSearchUrl(query: string): string {
  const params = new URLSearchParams({
    api: "1",
    query: query.trim(),
  });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

export function buildWazeRouteUrl(
  destination: string,
  favorite?: "home" | "work"
): string {
  if (favorite && !destination.trim()) {
    return `https://waze.com/ul?favorite=${favorite}&navigate=yes`;
  }
  const encoded = encodeURIComponent(destination.trim());
  return `https://waze.com/ul?q=${encoded}&navigate=yes`;
}

export function buildWazeSearchUrl(query: string): string {
  const encoded = encodeURIComponent(query.trim());
  return `https://waze.com/ul?q=${encoded}`;
}

export function buildMapRouteLinks(
  destination: string,
  mode: TravelMode,
  preferred: MapProvider,
  lang: Lang,
  favorite?: "home" | "work"
): ActionLink[] {
  const appleUrl = destination.trim() ? buildAppleMapsRouteUrl(destination, mode) : "";
  const googleUrl = destination.trim() ? buildGoogleMapsRouteUrl(destination, mode) : "";
  const wazeUrl = buildWazeRouteUrl(destination, favorite);

  const labels: Record<MapProvider, string> = {
    apple: lang === "ru" ? "Открыть в Apple Maps" : "Open in Apple Maps",
    google: lang === "ru" ? "Открыть в Google Maps" : "Open in Google Maps",
    waze: lang === "ru" ? "Открыть в Waze" : "Open in Waze",
  };

  const all: ActionLink[] = [];
  if (appleUrl) all.push({ label: labels.apple, url: appleUrl, provider: "apple" });
  if (googleUrl) all.push({ label: labels.google, url: googleUrl, provider: "google" });
  if (wazeUrl) all.push({ label: labels.waze, url: wazeUrl, provider: "waze" });

  // Order preferred first, then Apple Maps as built-in iOS fallback, then the rest
  all.sort((a, b) => {
    if (a.provider === preferred) return -1;
    if (b.provider === preferred) return 1;
    if (a.provider === "apple") return -1;
    if (b.provider === "apple") return 1;
    return 0;
  });

  if (all.length > 0) all[0].primary = true;
  return all;
}

export function buildMapSearchLinks(
  query: string,
  preferred: MapProvider,
  lang: Lang
): ActionLink[] {
  const labels: Record<MapProvider, string> = {
    apple: lang === "ru" ? "Искать в Apple Maps" : "Search in Apple Maps",
    google: lang === "ru" ? "Искать в Google Maps" : "Search in Google Maps",
    waze: lang === "ru" ? "Искать в Waze" : "Search in Waze",
  };

  const all: ActionLink[] = [
    { label: labels.apple, url: buildAppleMapsSearchUrl(query), provider: "apple" },
    { label: labels.google, url: buildGoogleMapsSearchUrl(query), provider: "google" },
    { label: labels.waze, url: buildWazeSearchUrl(query), provider: "waze" },
  ];

  all.sort((a, b) => {
    if (a.provider === preferred) return -1;
    if (b.provider === preferred) return 1;
    if (a.provider === "apple") return -1;
    if (b.provider === "apple") return 1;
    return 0;
  });

  all[0].primary = true;
  return all;
}

export function buildTelUrl(phone: string): string {
  return `tel:${sanitizePhone(phone)}`;
}

export function buildSmsUrl(phone: string, body?: string): string {
  const num = sanitizePhone(phone);
  if (body && body.trim()) {
    return `sms:${num}&body=${encodeURIComponent(body.trim())}`;
  }
  return `sms:${num}`;
}

export function buildMailtoUrl(email: string, subject?: string, body?: string): string {
  const parts: string[] = [];
  if (subject && subject.trim()) parts.push(`subject=${encodeURIComponent(subject.trim())}`);
  if (body && body.trim()) parts.push(`body=${encodeURIComponent(body.trim())}`);
  const qs = parts.length ? `?${parts.join("&")}` : "";
  return `mailto:${encodeURIComponent(email.trim())}${qs}`;
}

export function buildWhatsAppUrl(phoneOrEmpty: string, text?: string): string {
  const digits = sanitizePhone(phoneOrEmpty).replace(/^\+/, "");
  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  if (text && text.trim()) {
    return `${base}?text=${encodeURIComponent(text.trim())}`;
  }
  return base;
}

export function buildTelegramUrl(usernameOrEmpty: string, text?: string): string {
  const cleanUser = String(usernameOrEmpty || "").trim().replace(/^@/, "");
  if (cleanUser) {
    const base = `https://t.me/${encodeURIComponent(cleanUser)}`;
    return text && text.trim() ? `${base}?text=${encodeURIComponent(text.trim())}` : base;
  }
  if (text && text.trim()) {
    return `https://t.me/share/url?url=&text=${encodeURIComponent(text.trim())}`;
  }
  return "https://t.me/";
}

export function buildWebSearchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query.trim())}`;
}

export function buildYouTubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
}

export function buildAppleMusicSearchUrl(query: string): string {
  return `https://music.apple.com/search?term=${encodeURIComponent(query.trim())}`;
}

export function buildSpotifySearchUrl(query: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(query.trim())}`;
}

export function buildShortcutUrl(options: {
  shortcutName?: string;
  payload: string;
  callbackUrl?: string;
}): string {
  const name = encodeURIComponent(options.shortcutName || "SayDone");
  const text = encodeURIComponent(options.payload);
  if (options.callbackUrl) {
    const cb = encodeURIComponent(options.callbackUrl);
    return `shortcuts://x-callback-url/run-shortcut?name=${name}&input=text&text=${text}&x-success=${cb}&x-cancel=${cb}&x-error=${cb}`;
  }
  return `shortcuts://run-shortcut?name=${name}&input=text&text=${text}`;
}

/**
 * Documented common app URLs (universal HTTPS links or Apple-documented schemes only).
 */
export const COMMON_APP_LINKS: Record<string, { label: string; url: string }> = {
  "apple maps": { label: "Apple Maps", url: "https://maps.apple.com/" },
  "карты": { label: "Apple Maps", url: "https://maps.apple.com/" },
  "google maps": { label: "Google Maps", url: "https://www.google.com/maps" },
  "гугл карты": { label: "Google Maps", url: "https://www.google.com/maps" },
  "waze": { label: "Waze", url: "https://waze.com/ul" },
  "вейз": { label: "Waze", url: "https://waze.com/ul" },
  "youtube": { label: "YouTube", url: "https://www.youtube.com/" },
  "ютуб": { label: "YouTube", url: "https://www.youtube.com/" },
  "spotify": { label: "Spotify", url: "https://open.spotify.com/" },
  "спотифай": { label: "Spotify", url: "https://open.spotify.com/" },
  "apple music": { label: "Apple Music", url: "https://music.apple.com/" },
  "музыка": { label: "Apple Music", url: "https://music.apple.com/" },
  "music": { label: "Apple Music", url: "https://music.apple.com/" },
  "whatsapp": { label: "WhatsApp", url: "https://wa.me/" },
  "ватсап": { label: "WhatsApp", url: "https://wa.me/" },
  "telegram": { label: "Telegram", url: "https://t.me/" },
  "телеграм": { label: "Telegram", url: "https://t.me/" },
  "calendar": { label: "Calendar", url: "calshow://" },
  "календарь": { label: "Календарь", url: "calshow://" },
  "notes": { label: "Notes", url: "mobilenotes://" },
  "заметки": { label: "Заметки", url: "mobilenotes://" },
  "shortcuts": { label: "Shortcuts", url: "shortcuts://" },
  "команды": { label: "Команды", url: "shortcuts://" },
};

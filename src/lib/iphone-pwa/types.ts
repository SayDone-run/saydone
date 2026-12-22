export type Lang = "ru" | "en";

export type MapProvider = "apple" | "google" | "waze";

export type TravelMode = "driving" | "walking" | "transit" | "cycling";

export type ShortcutActionName =
  | "alarm"
  | "timer"
  | "flashlight"
  | "music"
  | "reminder"
  | "calendar"
  | "note"
  | "home"
  | "battery"
  | "focus"
  | "volume"
  | "brightness";

export interface SavedContact {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  whatsapp?: string;
  telegram?: string;
}

export interface SavedPlaces {
  home: string;
  work: string;
}

export interface PwaSettings {
  lang: Lang;
  defaultMap: MapProvider;
  places: SavedPlaces;
  contacts: SavedContact[];
  speakReplies: boolean;
  autoRun: boolean;
  useShortcutCallback: boolean;
  geminiEnabled: boolean;
  geminiKey: string;
  geminiModel: string;
}

export interface ActionLink {
  label: string;
  url: string;
  provider?: MapProvider;
  primary?: boolean;
}

export type ParsedActionKind =
  | "maps_route"
  | "maps_search"
  | "call"
  | "sms"
  | "email"
  | "whatsapp"
  | "telegram"
  | "web_search"
  | "youtube_search"
  | "music_search"
  | "open_url"
  | "shortcut"
  | "needs_place"
  | "needs_contact"
  | "blocked"
  | "unsupported"
  | "unknown";

export interface ParsedAction {
  kind: ParsedActionKind;
  title: string;
  summary: string;
  spoken: string;
  primaryUrl?: string;
  links?: ActionLink[];
  needsConfirmation?: boolean;
  confirmLabel?: string;
  needsShortcut?: boolean;
  shortcutPayload?: string;
  missingPlace?: "home" | "work";
  missingContactQuery?: string;
  meta?: Record<string, string>;
}

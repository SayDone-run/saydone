/**
 * Single source of truth for SayDone feature status on the website.
 * To launch a feature, change its status from "soon" to "available" here: the "Coming soon" notes,
 * the Docs lists and the download buttons follow. The name of each feature is in the dictionary
 * (src/i18n/en.ts, `features`); sentences that mention a status in running text are there too
 * and have to be edited by hand.
 */
export type FeatureStatus = "available" | "soon";

export const FEATURES = {
  // Available in the desktop app today (verified in apps/desktop source)
  chromeControl: "available",
  multiStep: "available",
  confirmGuard: "available",
  sensitiveBlock: "available",
  browserProfile: "available",
  appsClipboard: "available",
  localFiles: "available",
  systemVoice: "available",
  toneModes: "available",
  providers: "available",
  studioVoices: "available",
  installers: "available",
  nativeAppControl: "available",
  offlineSpeech: "available",

  // Not available yet
  macNativeControl: "soon",
  screenVision: "soon",
  messengers: "soon",
  killSwitch: "soon",
  bargeIn: "soon",
  wakeWord: "soon",
  showOnce: "soon",
  screenWatcher: "soon",
  parallelTasks: "soon",
  scheduling: "soon",
  newVoices: "soon",
  voiceClone: "soon",
  android: "soon",
  macInstaller: "soon",
} as const satisfies Record<string, FeatureStatus>;

export type FeatureId = keyof typeof FEATURES;

const FEATURE_IDS = Object.keys(FEATURES) as FeatureId[];

export function isAvailable(id: FeatureId): boolean {
  return FEATURES[id] === "available";
}

export const AVAILABLE_FEATURES: FeatureId[] = FEATURE_IDS.filter((id) => isAvailable(id));
export const SOON_FEATURES: FeatureId[] = FEATURE_IDS.filter((id) => !isAvailable(id));

import type { ProfilePatch, ProfileSnapshot } from "./profile";
import type { BusinessStatusSnapshot, WooCommerceConnectInput, WooCommerceTestResult } from "./businessTypes";
import type { SayDonePhotosBridge } from "./photoTypes";
import type { McpBridgeApi } from "./mcpTypes";
export type OrbitState =
  | "idle"
  | "listening"
  | "thinking"
  | "acting"
  | "confirm"
  | "done";

export type ToneMode = "polite" | "direct" | "unfiltered";

export type ProviderGroup = "free-local" | "free-cloud" | "flagship-custom";

export type ProviderId =
  | "ollama"
  | "lmstudio"
  | "groq"
  | "gemini"
  | "openrouter"
  | "github-models"
  | "openai"
  | "anthropic"
  | "xai"
  | "mistral"
  | "custom";

/** Services that are used only for speech have a key too. */
export type KeyOwner = ProviderId | "elevenlabs" | "deepgram";

/** Who turns speech into text and answers aloud. */
export type SpeechServiceId =
  | "auto"
  | "computer"
  | "gemini"
  | "groq"
  | "elevenlabs"
  | "deepgram"
  | "mistral"
  | "xai"
  | "openai";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type ActionTier =
  | "tier1_native_api"
  | "tier2_fs_browser"
  | "tier3_screen_vision"
  | "tier4_confirm_guard";

export interface CosmicVoiceProfile {
  slug: string;
  name: string;
  gender: "Female" | "Male";
  ageProfile: number;
  timbre: string;
  role: string;
  sampleRate: string;
  badge?: string;
}

export interface ProviderConfig {
  provider: ProviderId;
  model: string;
  baseUrl?: string;
  hasStoredKey: boolean;
}

export interface GuardrailSettings {
  alwaysConfirmSend: boolean;
  alwaysConfirmDelete: boolean;
  alwaysConfirmPay: boolean;
  alwaysConfirmShell: boolean;
  maskPasswordFields: boolean;
}

export interface PermissionSnapshot {
  microphone: "granted" | "prompt" | "denied";
  accessibility: "granted" | "prompt" | "denied";
  screenRecording: "granted" | "prompt" | "denied";
  hotkeyRegistered: boolean;
  hotkey: string;
}

export interface AppSettings {
  provider: ProviderConfig;
  voiceSlug: string;
  /** Unset means automatic. */
  /** "same": aloud to a spoken command, in writing to a typed one. */
  answers?: "same" | "voice" | "text";
  speech?: { listen: SpeechServiceId; speak: SpeechServiceId };
  language: string;
  toneMode: ToneMode;
  hotkey: string;
  bargeInThresholdMs: number;
  followActiveTarget: boolean;
  dryRun?: boolean;
  guardrails: GuardrailSettings;
}

export interface TargetHighlightPayload {
  x: number;
  y: number;
  width: number;
  height: number;
  actionLabel: string;
  state: OrbitState;
  elementTag?: string;
  timestamp?: number;
  /** Element's own corner radius in screen DIP. */
  radius?: number;
  /** Live position update for the current target (no glide animation). */
  tracking?: boolean;
  /** Bounds cannot be trusted right now: hide the outline. */
  hidden?: boolean;
  hideReason?: string;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BrowserSnapshotElement {
  id: number;
  tag: string;
  role: string;
  label: string;
  selector: string;
  type?: string;
  isPassword?: boolean;
  bbox: BoundingBox;
  viewportBbox: BoundingBox;
}

export interface ProposedAction {
  id: string;
  tool: string;
  title: string;
  target: string;
  summary: string;
  payload: Record<string, unknown>;
  tier: ActionTier;
  risk: RiskLevel;
  requiresConfirm: boolean;
  reason?: string;
}

export interface ConfirmRequest {
  id: string;
  action: ProposedAction;
  createdAt: number;
}

export interface VoiceSessionSnapshot {
  state: OrbitState;
  transcript: string;
  assistantReply: string;
  waveform: number[];
  bargeInLatencyMs: number;
  activeTier: ActionTier | null;
  pendingConfirm: ConfirmRequest | null;
  ttsAudioBase64?: string | null;
  /** Set when the app should listen for a spoken answer to this confirmation. */
  listenForConfirm?: string | null;
}

export type EmergencyStopSource = "double_esc" | "button" | "instant_command" | "api";

export interface EmergencyStopEvent {
  source: EmergencyStopSource;
  epoch: number;
  timestamp: number;
  abortedHandles: number;
  killedProcesses: number;
  releasedKeys: string[];
}

export type InstantCommandKind =
  | "scroll"
  | "back"
  | "reload"
  | "close_tab"
  | "open_tab"
  | "open_site"
  | "stop";

export interface InstantCommandMatch {
  kind: InstantCommandKind;
  direction?: "down" | "up" | "top" | "bottom";
  siteName?: string;
  url?: string;
  raw: string;
}

export interface InstantCommandResult {
  matched: boolean;
  kind: InstantCommandKind;
  reply: string;
  latencyMs: number;
  dryRun: boolean;
}

export type MemoryCategory = "preference" | "recent_task" | "app_note" | "person";

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  appName?: string;
  userApproved: boolean;
  createdAt: number;
  updatedAt: number;
}

export type RecordedStepAction = "navigate" | "click" | "type" | "scroll";

export interface RecordedElementLocator {
  tag?: string;
  role?: string;
  label?: string;
  selector?: string;
  type?: string;
  isPassword?: boolean;
}

export interface RecordedBrowserStep {
  id: string;
  action: RecordedStepAction;
  url?: string;
  text?: string;
  pressEnter?: boolean;
  direction?: "down" | "up" | "left" | "right" | "top" | "bottom";
  amount?: number;
  locator?: RecordedElementLocator;
  recordedAt: number;
}

export interface BrowserRecording {
  id: string;
  name: string;
  description?: string;
  parameters: string[];
  steps: RecordedBrowserStep[];
  createdAt: number;
  updatedAt: number;
}

export interface RecordingStatusSnapshot {
  isRecording: boolean;
  activeStepCount: number;
  startedAt: number | null;
  recordings: BrowserRecording[];
}

export interface ReplayResult {
  status: "completed" | "needs_confirm" | "blocked" | "aborted" | "error";
  recordingId: string;
  completedSteps: number;
  totalSteps: number;
  nextStepIndex?: number;
  pendingAction?: ProposedAction;
  error?: string;
}

export type ScheduleTarget =
  | { kind: "command"; command: string }
  | { kind: "recording"; recordingId: string; params?: Record<string, string> };

export type ScheduleTrigger =
  | { kind: "interval"; intervalMs: number }
  | { kind: "once"; runAt: number }
  | { kind: "daily"; timeOfDay: string };

export type ScheduleRunStatus =
  | "completed"
  | "waiting_confirm"
  | "missed"
  | "blocked"
  | "error";

export interface ScheduleItem {
  id: string;
  name: string;
  target: ScheduleTarget;
  trigger: ScheduleTrigger;
  paused: boolean;
  nextRunAt: number | null;
  lastRunAt: number | null;
  lastStatus: ScheduleRunStatus | null;
  createdAt: number;
  updatedAt: number;
}

export interface ScheduleRunRecord {
  id: string;
  scheduleId: string;
  scheduleName: string;
  scheduledFor: number;
  executedAt: number;
  status: ScheduleRunStatus;
  summary: string;
}

export interface ScheduleSnapshot {
  schedules: ScheduleItem[];
  history: ScheduleRunRecord[];
}

export interface MemorySnapshot {
  enabled: boolean;
  entries: MemoryEntry[];
  filePath: string;
}

export interface DryRunPlanEntry {
  id: string;
  tool: string;
  target: string;
  summary: string;
  highlighted: boolean;
  bbox?: BoundingBox;
  timestamp: number;
}

export interface EmergencyStopStatus {
  globalDoubleEscSupported: boolean;
  mode: "global-passive" | "window-only";
  note: string;
  stopCount: number;
  lastStop: EmergencyStopEvent | null;
}

export interface ProfileResult {
  ok: boolean;
  snapshot: ProfileSnapshot;
  error?: string;
}

export interface SayDoneBridge {
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  saveApiKey(provider: KeyOwner, apiKey: string): Promise<{ ok: boolean }>;
  clearApiKey(provider: KeyOwner): Promise<{ ok: boolean }>;
  /** Names of the services with a saved key, never the keys. */
  savedKeys(): Promise<KeyOwner[]>;
  clearBrowserData?(): Promise<{ ok: boolean }>;
  getPermissions(): Promise<PermissionSnapshot>;
  requestPermission?(kind: "microphone" | "accessibility" | "screenRecording"): Promise<PermissionSnapshot>;
  getSession(): Promise<VoiceSessionSnapshot>;
  startListening(): Promise<VoiceSessionSnapshot>;
  stopListening(): Promise<VoiceSessionSnapshot>;
  triggerBargeIn(): Promise<VoiceSessionSnapshot>;
  emergencyStop?(): Promise<EmergencyStopEvent>;
  getEmergencyStopStatus?(): Promise<EmergencyStopStatus>;
  getMemory?(): Promise<MemorySnapshot>;
  setMemoryEnabled?(enabled: boolean): Promise<MemorySnapshot>;
  addMemoryEntry?(input: {
    category: MemoryCategory;
    title: string;
    content: string;
    appName?: string;
    sourceUrl?: string;
    userApproved?: boolean;
  }): Promise<{ ok: boolean; entry?: MemoryEntry; error?: string }>;
  updateMemoryEntry?(
    id: string,
    patch: { title?: string; content?: string; appName?: string },
  ): Promise<{ ok: boolean; entry?: MemoryEntry; error?: string }>;
  deleteMemoryEntry?(id: string): Promise<{ ok: boolean; deleted: boolean }>;
  clearMemory?(): Promise<MemorySnapshot>;
  profile?: {
    get(): Promise<ProfileSnapshot>;
    update(patch: ProfilePatch): Promise<ProfileResult>;
    clear(): Promise<ProfileSnapshot>;
    pickLogo(companyId: string): Promise<ProfileResult>;
    removeLogo(companyId: string): Promise<ProfileResult>;
  };
  getRecordings?(): Promise<RecordingStatusSnapshot>;
  startRecording?(): Promise<RecordingStatusSnapshot>;
  stopRecording?(name: string, description?: string): Promise<{ ok: boolean; recording?: BrowserRecording; error?: string }>;
  cancelRecording?(): Promise<RecordingStatusSnapshot>;
  deleteRecording?(id: string): Promise<{ ok: boolean; deleted: boolean }>;
  replayRecording?(id: string, params?: Record<string, string>): Promise<ReplayResult>;
  getSchedules?(): Promise<ScheduleSnapshot>;
  createSchedule?(input: {
    name: string;
    target: ScheduleTarget;
    trigger: ScheduleTrigger;
    paused?: boolean;
  }): Promise<{ ok: boolean; schedule?: ScheduleItem; error?: string }>;
  setSchedulePaused?(id: string, paused: boolean): Promise<{ ok: boolean; schedule?: ScheduleItem; error?: string }>;
  deleteSchedule?(id: string): Promise<{ ok: boolean; deleted: boolean }>;
  submitTextCommand(text: string): Promise<VoiceSessionSnapshot>;
  /** Transcribes a recording that may turn out to be complete. Never acts on it. */
  transcribeEarly(id: number, audioBase64: string, mimeType: string): Promise<void>;
  /** A typed command, or a typed answer to the question on screen. */
  submitCommand?(text: string): Promise<VoiceSessionSnapshot>;
  submitAudio(audioBase64: string, mimeType: string, earlyId?: number): Promise<VoiceSessionSnapshot>;
  updateWaveform(levels: number[]): Promise<void>;
  resolveConfirm(id: string, approved: boolean): Promise<VoiceSessionSnapshot>;
  setOrbitState(state: OrbitState): Promise<VoiceSessionSnapshot>;
  resizeWindow(width: number, height: number): Promise<void>;
  setSettingsOpen?(open: boolean): Promise<void>;
  onSessionUpdate(listener: (snapshot: VoiceSessionSnapshot) => void): () => void;
  onTargetHighlight(listener: (payload: TargetHighlightPayload) => void): () => void;
  onTargetClear(listener: () => void): () => void;
  emitTargetHighlight(payload: TargetHighlightPayload): Promise<void>;
  clearTargetHighlight(): Promise<void>;
  photos?: SayDonePhotosBridge;
  business?: {
    getStatus(): Promise<BusinessStatusSnapshot>;
    testWooCommerce(input: {
      storeUrl: string;
      username: string;
      applicationPassword?: string;
    }): Promise<WooCommerceTestResult>;
    connectWooCommerce(
      input: WooCommerceConnectInput,
    ): Promise<{ result: WooCommerceTestResult; status: BusinessStatusSnapshot }>;
    disconnectWooCommerce(): Promise<BusinessStatusSnapshot>;
    acknowledgePrivacy(accepted: boolean): Promise<BusinessStatusSnapshot>;
  };
  mcp?: McpBridgeApi;
}

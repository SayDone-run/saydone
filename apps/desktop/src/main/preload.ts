import { contextBridge, ipcRenderer } from "electron";
import type { WooCommerceConnectInput } from "../shared/businessTypes";
import type {
  McpExtensionsSnapshot,
  McpHostConfig,
  McpServerInput,
  McpToolPolicy,
} from "../shared/mcpTypes";
import type { PhotoIndexProgress, PhotoSearchQuery } from "../shared/photoTypes";
import type { InterpreterEvent } from "../shared/interpreter";
import type {
  AppSettings,
  OrbitState,
  KeyOwner,
  ProviderId,
  SayDoneBridge,
  TargetHighlightPayload,
  VoiceSessionSnapshot,
} from "../shared/types";

const api: SayDoneBridge = {
  getSettings: () => ipcRenderer.invoke("saydone:get-settings"),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke("saydone:update-settings", patch),
  saveApiKey: (provider: KeyOwner, apiKey: string) =>
    ipcRenderer.invoke("saydone:save-api-key", provider, apiKey),
  clearApiKey: (provider: KeyOwner) =>
    ipcRenderer.invoke("saydone:clear-api-key", provider),
  savedKeys: () => ipcRenderer.invoke("saydone:saved-keys"),
  clearBrowserData: () => ipcRenderer.invoke("saydone:clear-browser-data"),
  getPermissions: () => ipcRenderer.invoke("saydone:get-permissions"),
  requestPermission: (kind: "microphone" | "accessibility" | "screenRecording") =>
    ipcRenderer.invoke("saydone:request-permission", kind),
  getSession: () => ipcRenderer.invoke("saydone:get-session"),
  startListening: () => ipcRenderer.invoke("saydone:start-listening"),
  stopListening: () => ipcRenderer.invoke("saydone:stop-listening"),
  triggerBargeIn: () => ipcRenderer.invoke("saydone:trigger-barge-in"),
  emergencyStop: () => ipcRenderer.invoke("saydone:emergency-stop"),
  getEmergencyStopStatus: () => ipcRenderer.invoke("saydone:get-emergency-stop-status"),
  getMemory: () => ipcRenderer.invoke("saydone:memory-get"),
  setMemoryEnabled: (enabled: boolean) => ipcRenderer.invoke("saydone:memory-set-enabled", enabled),
  addMemoryEntry: (input) => ipcRenderer.invoke("saydone:memory-add", input),
  updateMemoryEntry: (id, patch) => ipcRenderer.invoke("saydone:memory-update", id, patch),
  deleteMemoryEntry: (id) => ipcRenderer.invoke("saydone:memory-delete", id),
  clearMemory: () => ipcRenderer.invoke("saydone:memory-clear"),
  profile: {
    get: () => ipcRenderer.invoke("saydone:profile-get"),
    update: (patch) => ipcRenderer.invoke("saydone:profile-update", patch),
    clear: () => ipcRenderer.invoke("saydone:profile-clear"),
    pickLogo: (companyId) => ipcRenderer.invoke("saydone:profile-pick-logo", companyId),
    removeLogo: (companyId) => ipcRenderer.invoke("saydone:profile-remove-logo", companyId),
  },
  getRecordings: () => ipcRenderer.invoke("saydone:recordings-get"),
  startRecording: () => ipcRenderer.invoke("saydone:recordings-start"),
  stopRecording: (name, description) => ipcRenderer.invoke("saydone:recordings-stop", name, description),
  cancelRecording: () => ipcRenderer.invoke("saydone:recordings-cancel"),
  deleteRecording: (id) => ipcRenderer.invoke("saydone:recordings-delete", id),
  replayRecording: (id, params) => ipcRenderer.invoke("saydone:recordings-replay", id, params),
  getSchedules: () => ipcRenderer.invoke("saydone:schedules-get"),
  createSchedule: (input) => ipcRenderer.invoke("saydone:schedules-create", input),
  setSchedulePaused: (id, paused) => ipcRenderer.invoke("saydone:schedules-pause", id, paused),
  deleteSchedule: (id) => ipcRenderer.invoke("saydone:schedules-delete", id),
  submitTextCommand: (text: string) =>
    ipcRenderer.invoke("saydone:submit-command", text),
  transcribeEarly: (id: number, audioBase64: string, mimeType: string) =>
    ipcRenderer.invoke("saydone:transcribe-early", id, audioBase64, mimeType),
  startPointing: () => ipcRenderer.invoke("saydone:point-start"),
  clearPointed: () => ipcRenderer.invoke("saydone:point-clear"),
  onBeginVoice: (listener: () => void) => {
    const wrapped = () => listener();
    ipcRenderer.on("saydone:begin-voice", wrapped);
    return () => ipcRenderer.removeListener("saydone:begin-voice", wrapped);
  },
  getMailStatus: () => ipcRenderer.invoke("saydone:mail-status"),
  connectMail: (input) => ipcRenderer.invoke("saydone:mail-connect", input),
  forgetMail: () => ipcRenderer.invoke("saydone:mail-forget"),
  submitAudio: (audioBase64: string, mimeType: string, earlyId?: number) =>
    ipcRenderer.invoke("saydone:submit-audio", audioBase64, mimeType, earlyId),
  updateWaveform: (levels: number[]) =>
    ipcRenderer.invoke("saydone:update-waveform", levels),
  resolveConfirm: (id: string, approved: boolean) =>
    ipcRenderer.invoke("saydone:resolve-confirm", id, approved),
  setOrbitState: (state: OrbitState) =>
    ipcRenderer.invoke("saydone:set-orbit-state", state),
  setSettingsOpen: (open: boolean) => ipcRenderer.invoke("saydone:set-settings-open", open === true),
  resizeWindow: (width: number, height: number) =>
    ipcRenderer.invoke("saydone:resize-window", width, height),
  onSessionUpdate: (listener: (snapshot: VoiceSessionSnapshot) => void) => {
    const wrapped = (
      _event: Electron.IpcRendererEvent,
      snapshot: VoiceSessionSnapshot,
    ) => listener(snapshot);
    ipcRenderer.on("saydone:session-update", wrapped);
    return () => ipcRenderer.removeListener("saydone:session-update", wrapped);
  },
  onTargetHighlight: (listener: (payload: TargetHighlightPayload) => void) => {
    const wrapped = (
      _event: Electron.IpcRendererEvent,
      payload: TargetHighlightPayload,
    ) => listener(payload);
    ipcRenderer.on("saydone:target-highlight", wrapped);
    return () => ipcRenderer.removeListener("saydone:target-highlight", wrapped);
  },
  onTargetClear: (listener: () => void) => {
    const wrapped = () => listener();
    ipcRenderer.on("saydone:target-clear", wrapped);
    return () => ipcRenderer.removeListener("saydone:target-clear", wrapped);
  },
  interpreter: {
    start: (options) => ipcRenderer.invoke("saydone:interpreter-start", options),
    stop: (message) => ipcRenderer.invoke("saydone:interpreter-stop", message),
    phrase: (wavBase64) => ipcRenderer.invoke("saydone:interpreter-phrase", wavBase64),
    onEvent: (listener) => {
      const wrapped = (_event: unknown, payload: InterpreterEvent) => listener(payload);
      ipcRenderer.on("saydone:interpreter-event", wrapped);
      return () => ipcRenderer.removeListener("saydone:interpreter-event", wrapped);
    },
  },
  platform: process.platform,
  emitTargetHighlight: (payload: TargetHighlightPayload) =>
    ipcRenderer.invoke("saydone:target-highlight", payload),
  clearTargetHighlight: () => ipcRenderer.invoke("saydone:target-clear"),
  photos: {
    getSnapshot: () => ipcRenderer.invoke("saydone:photos-get-snapshot"),
    pickFolder: () => ipcRenderer.invoke("saydone:photos-pick-folder"),
    addFolder: (folderPath: string) => ipcRenderer.invoke("saydone:photos-add-folder", folderPath),
    removeFolder: (folderPath: string) => ipcRenderer.invoke("saydone:photos-remove-folder", folderPath),
    startIndexing: (folderPath?: string) => ipcRenderer.invoke("saydone:photos-start-indexing", folderPath),
    pauseIndexing: () => ipcRenderer.invoke("saydone:photos-pause-indexing"),
    resumeIndexing: () => ipcRenderer.invoke("saydone:photos-resume-indexing"),
    stopIndexing: () => ipcRenderer.invoke("saydone:photos-stop-indexing"),
    search: (query: PhotoSearchQuery) => ipcRenderer.invoke("saydone:photos-search", query),
    onProgress: (listener: (progress: PhotoIndexProgress) => void) => {
      const wrapped = (_event: Electron.IpcRendererEvent, progress: PhotoIndexProgress) =>
        listener(progress);
      ipcRenderer.on("saydone:photos-progress", wrapped);
      return () => ipcRenderer.removeListener("saydone:photos-progress", wrapped);
    },
  },
  mcp: {
    getSnapshot: () => ipcRenderer.invoke("saydone:mcp-get-snapshot"),
    addServer: (input: McpServerInput) => ipcRenderer.invoke("saydone:mcp-add-server", input),
    removeServer: (serverId: string) => ipcRenderer.invoke("saydone:mcp-remove-server", serverId),
    setServerEnabled: (serverId: string, enabled: boolean) =>
      ipcRenderer.invoke("saydone:mcp-set-server-enabled", serverId, enabled),
    reconnectServer: (serverId: string) => ipcRenderer.invoke("saydone:mcp-reconnect-server", serverId),
    setToolPolicy: (serverId: string, rawToolName: string, policy: McpToolPolicy) =>
      ipcRenderer.invoke("saydone:mcp-set-tool-policy", serverId, rawToolName, policy),
    importConfigJson: (jsonText: string) => ipcRenderer.invoke("saydone:mcp-import-json", jsonText),
    setHostConfig: (patch: Partial<McpHostConfig>) =>
      ipcRenderer.invoke("saydone:mcp-set-host-config", patch),
    getHostToken: () => ipcRenderer.invoke("saydone:mcp-get-host-token"),
    regenerateHostToken: () => ipcRenderer.invoke("saydone:mcp-regenerate-host-token"),
    onUpdate: (listener: (snapshot: McpExtensionsSnapshot) => void) => {
      const wrapped = (
        _event: Electron.IpcRendererEvent,
        snapshot: McpExtensionsSnapshot,
      ) => listener(snapshot);
      ipcRenderer.on("saydone:mcp-update", wrapped);
      return () => ipcRenderer.removeListener("saydone:mcp-update", wrapped);
    },
  },
  business: {
    getStatus: () => ipcRenderer.invoke("saydone:business:get-status"),
    testWooCommerce: (input: { storeUrl: string; username: string; applicationPassword?: string }) =>
      ipcRenderer.invoke("saydone:business:test-woocommerce", input),
    connectWooCommerce: (input: WooCommerceConnectInput) =>
      ipcRenderer.invoke("saydone:business:connect-woocommerce", input),
    disconnectWooCommerce: () => ipcRenderer.invoke("saydone:business:disconnect-woocommerce"),
    acknowledgePrivacy: (accepted: boolean) =>
      ipcRenderer.invoke("saydone:business:ack-privacy", accepted),
  },
};

contextBridge.exposeInMainWorld("saydone", api);

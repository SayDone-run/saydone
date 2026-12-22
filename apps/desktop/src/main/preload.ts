import { contextBridge, ipcRenderer } from "electron";
import type {
  AppSettings,
  OrbitState,
  ProviderId,
  SayDoneBridge,
  VoiceSessionSnapshot,
} from "../shared/types";

const api: SayDoneBridge = {
  getSettings: () => ipcRenderer.invoke("saydone:get-settings"),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke("saydone:update-settings", patch),
  saveApiKey: (provider: ProviderId, apiKey: string) =>
    ipcRenderer.invoke("saydone:save-api-key", provider, apiKey),
  clearApiKey: (provider: ProviderId) =>
    ipcRenderer.invoke("saydone:clear-api-key", provider),
  getPermissions: () => ipcRenderer.invoke("saydone:get-permissions"),
  getSession: () => ipcRenderer.invoke("saydone:get-session"),
  startListening: () => ipcRenderer.invoke("saydone:start-listening"),
  stopListening: () => ipcRenderer.invoke("saydone:stop-listening"),
  triggerBargeIn: () => ipcRenderer.invoke("saydone:trigger-barge-in"),
  submitTextCommand: (text: string) =>
    ipcRenderer.invoke("saydone:submit-command", text),
  submitAudio: (audioBase64: string, mimeType: string) =>
    ipcRenderer.invoke("saydone:submit-audio", audioBase64, mimeType),
  updateWaveform: (levels: number[]) =>
    ipcRenderer.invoke("saydone:update-waveform", levels),
  resolveConfirm: (id: string, approved: boolean) =>
    ipcRenderer.invoke("saydone:resolve-confirm", id, approved),
  setOrbitState: (state: OrbitState) =>
    ipcRenderer.invoke("saydone:set-orbit-state", state),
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
};

contextBridge.exposeInMainWorld("saydone", api);

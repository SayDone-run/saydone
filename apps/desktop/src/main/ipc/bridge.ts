import type { Rectangle } from "electron";
import { clampRect, hudBounds, HUD_SIZE, settingsBounds, SETTINGS_MIN } from "../windowGeometry";
import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  screen,
  safeStorage,
  shell,
  systemPreferences,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import type {
  ProposedAction,
  AppSettings,
  OrbitState,
  PermissionSnapshot,
  KeyOwner,
  ProviderId,
  TargetHighlightPayload,
  VoiceSessionSnapshot,
} from "../../shared/types";
import { CdpBrowserEngine } from "../browser/cdpEngine";
import { DRY_RUN_SYSTEM_NOTE, DryRunController } from "../control/dryRun";
import {
  executeInstantCommand,
  parseInstantCommand,
} from "../control/instantCommands";
import { LocalMemoryStore } from "../memory/localMemory";
import { registerProfileIpc } from "../profile/ipc";
import { ProfileStore } from "../profile/profileStore";
import {
  BrowserRecorderStore,
  replayBrowserRecording,
  type ReplayPauseState,
} from "../workflows/recorder";
import { ScheduleManager } from "../workflows/scheduler";
import {
  EmergencyStopController,
  releaseLinuxModifierKeys,
} from "../control/emergencyStop";
import { TargetOverlayManager } from "../overlay/targetOverlayManager";
import { DEFAULT_OS_TOOLS, resumeAgentTurn, runAgentTurn, type AgentResumeState, type ChatMessage } from "../llm/provider";
import { McpClientManager } from "../mcp/clientManager";
import { SayDoneMcpHostServer } from "../mcp/hostServer";
import { BusinessStoreManager, registerBusinessIpc } from "../business";
import { registerMcpIpc } from "../mcp/ipc";
import { PhotoEngine, registerPhotoIpc } from "../photos";
import { McpSecretStore } from "../mcp/secretStore";
import { DEFAULT_GUARDRAILS } from "../os/confirmGuard";
import { NativeOsEngine, type ExecutionResult, type ToolCallInput } from "../os/engine";
import { LinuxNativeUiAdapter } from "../os/linuxNativeUiAdapter";
import { MacOsNativeUiAdapter } from "../os/macosNativeUiAdapter";
import { WindowsNativeUiAdapter } from "../os/windowsNativeUiAdapter";
import { UnsupportedNativeUiAdapter, type NativeUiAdapter } from "../os/nativeUiAdapter";
import { checkSensitiveSurface } from "../os/sensitiveSurface";
import {
  LinuxX11CaptureProvider,
  matchesExpectedWindow,
  RealScreenVisionService,
  type CapturedWindowInfo,
  type ScreenCaptureProvider,
  type ScreenCaptureResult,
} from "../vision/screenVision";
import { parseSpokenConfirm, spokenConfirmQuestion } from "../control/spokenConfirm";
import { resolveSpeech } from "../../shared/speech";
import { isSpeaking } from "../voice/cloudSpeech";
import { SystemTtsAdapter, WhisperSttAdapter } from "../voice/adapters";
import { warmUpLocalSpeech } from "../voice/localWhisper";
import { VoicePipeline } from "../voice/pipeline";

const DEFAULT_SETTINGS: AppSettings = {
  provider: {
    provider: "ollama",
    model: "qwen2.5:7b",
    baseUrl: "http://127.0.0.1:11434",
    hasStoredKey: false,
  },
  voiceSlug: "nova",
  language: "auto",
  toneMode: "direct",
  hotkey: process.platform === "darwin" ? "Option+Space" : "Alt+Space",
  bargeInThresholdMs: 120,
  followActiveTarget: true,
  dryRun: false,
  guardrails: DEFAULT_GUARDRAILS,
};

interface StoredSecrets {
  [provider: string]: string; // base64 encrypted buffer
}

export function mapDarwinPermissions(input: {
  microphoneStatus: string;
  screenStatus: string;
  accessibilityTrusted: boolean;
  hotkeyRegistered: boolean;
  hotkey: string;
}): PermissionSnapshot {
  const mapMedia = (status: string): "granted" | "prompt" | "denied" => {
    if (status === "granted") return "granted";
    if (status === "denied" || status === "restricted") return "denied";
    return "prompt";
  };
  return {
    microphone: mapMedia(input.microphoneStatus),
    accessibility: input.accessibilityTrusted ? "granted" : "prompt",
    screenRecording: mapMedia(input.screenStatus),
    hotkeyRegistered: input.hotkeyRegistered,
    hotkey: input.hotkey,
  };
}

/** Files made in a turn, so that the next words can mean them: "take the background off it". */
function madeFiles(results: ExecutionResult[]): string {
  const paths = results.flatMap((r) => {
    const out = r.status === "executed" ? (r.output as Record<string, unknown> | undefined) : undefined;
    return [out?.path, out?.outputPath, out?.savedPath].filter((p): p is string => typeof p === "string");
  });
  return paths.length ? `\n(Files: ${[...new Set(paths)].slice(-5).join(", ")})` : "";
}

export class DesktopIpcBridge {
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private secrets: StoredSecrets = {};
  private pipeline = new VoicePipeline();
  private engine: NativeOsEngine;
  private browserEngine: CdpBrowserEngine;
  private overlayManager?: TargetOverlayManager;
  private pendingTool: ToolCallInput | null = null;
  private pendingResume: AgentResumeState | null = null;
  private pendingReplay: ReplayPauseState | null = null;
  /** Transcription started at a pause, before it is known that the person has finished. */
  private earlyTranscript: { id: number; text: Promise<string>; abort: AbortController } | null = null;
  /** Grows with every recording, so a late transcript of an older one is dropped. */
  private recordingId = 0;
  /** The confirmation on screen when the current recording began: only it can be answered. */
  private recordingConfirmId: string | null = null;
  private commandWasSpoken = false;
  private emergencyStopCtrl: EmergencyStopController;
  private dryRunCtrl = new DryRunController();
  private memoryStore: LocalMemoryStore;
  private talk: { at: number; said: string; answered: string }[] = [];
  private profile: ProfileStore;
  /** Kept so that the AI still knows it after the person has answered a question. */
  private turnSystemNote: string | undefined;
  private recorderStore: BrowserRecorderStore;
  private scheduleManager: ScheduleManager;
  private photoEngine: PhotoEngine;
  private lastInstantResult: {
    matched: boolean;
    kind: string;
    reply: string;
    latencyMs: number;
    dryRun: boolean;
  } | null = null;
  private activeCommandEpoch = 0;
  private pendingHostConfirm: { id: string; resolve: (approved: boolean) => void } | null = null;
  private mcpSecretStore: McpSecretStore;
  private mcpManager: McpClientManager;
  private businessManager: BusinessStoreManager;
  private mcpHostServer: SayDoneMcpHostServer;
  private getWindow: () => BrowserWindow | null;
  private settingsWindowOpen = false;
  private settingsUserSized = false;
  private hudAnchorY: number | null = null;
  private ignoreResizeUntil = 0;
  private hudBoundsBeforeSettings: Rectangle | null = null;
  private settingsResizeListener: (() => void) | null = null;

  private windowStatePath(): string {
    return path.join(app.getPath("userData"), "window-state.json");
  }

  private readWindowState(): { settings?: { width: number; height: number } } {
    try {
      return JSON.parse(fs.readFileSync(this.windowStatePath(), "utf8"));
    } catch {
      return {};
    }
  }

  private writeWindowState(state: { settings?: { width: number; height: number } }): void {
    try {
      fs.writeFileSync(this.windowStatePath(), JSON.stringify(state));
    } catch {
      /* best effort */
    }
  }
  private isHotkeyRegistered: () => boolean;

  constructor(
    getWindow: () => BrowserWindow | null,
    overlayManager?: TargetOverlayManager,
    isHotkeyRegistered?: () => boolean,
  ) {
    this.getWindow = getWindow;
    this.overlayManager = overlayManager;
    this.isHotkeyRegistered = isHotkeyRegistered ?? (() => true);
    this.loadPersistedState();
    this.overlayManager?.setEnabled(this.settings.followActiveTarget);

    this.memoryStore = new LocalMemoryStore(
      path.join(app.getPath("userData"), "saydone-memory.json"),
    );
    this.profile = new ProfileStore(path.join(app.getPath("userData"), "profile"), safeStorage);
    this.recorderStore = new BrowserRecorderStore(
      path.join(app.getPath("userData"), "saydone-recordings.json"),
    );
    this.scheduleManager = new ScheduleManager({
      filePath: path.join(app.getPath("userData"), "saydone-schedules.json"),
      executor: async (item) => {
        if (item.target.kind === "recording") {
          const res = await this.runRecordingReplay(item.target.recordingId, item.target.params ?? {});
          if (res.status === "needs_confirm") {
            return {
              status: "waiting_confirm",
              summary: "Paused — waiting for human confirmation before risky step.",
            };
          }
          if (res.status === "completed") {
            return {
              status: "completed",
              summary: `Replayed ${res.completedSteps}/${res.totalSteps} step(s).`,
            };
          }
          return {
            status: res.status === "blocked" ? "blocked" : "error",
            summary: res.error ?? `Replay ${res.status}.`,
          };
        }
        const snap = await this.handleCommand(item.target.command);
        if (snap.pendingConfirm) {
          return {
            status: "waiting_confirm",
            summary: `Paused — waiting for human confirmation (${snap.pendingConfirm.action.title}).`,
          };
        }
        return {
          status: "completed",
          summary: snap.assistantReply || "Scheduled command completed.",
        };
      },
    });
    this.scheduleManager.start(1000);

    const chromeProfileDir =
      process.env.SAYDONE_CHROME_PROFILE ||
      path.join(app.getPath("userData"), "chrome-profile");
    fs.mkdirSync(chromeProfileDir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      try { fs.chmodSync(chromeProfileDir, 0o700); } catch { /* ignore */ }
    }

    this.browserEngine = new CdpBrowserEngine({
      userDataDir: chromeProfileDir,
      getDisplayScale: (sx, sy) => screen.getDisplayNearestPoint({ x: Math.round(sx), y: Math.round(sy) }).scaleFactor,
      onTargetHighlight: (payload) => {
        if (this.settings.followActiveTarget) {
          this.overlayManager?.highlight(payload);
        }
      },
      onTargetClear: () => {
        this.overlayManager?.clear();
      },
    });

    const nativeUiAdapter: NativeUiAdapter =
      process.platform === "linux"
        ? new LinuxNativeUiAdapter()
        : process.platform === "win32"
          ? new WindowsNativeUiAdapter()
          : process.platform === "darwin"
            ? new MacOsNativeUiAdapter()
            : new UnsupportedNativeUiAdapter(process.platform);

    const captureProvider = this.createScreenCaptureProvider(nativeUiAdapter);
    const visionService = new RealScreenVisionService({
      captureProvider,
      getLlmConfig: () => ({
        config: this.settings.provider,
        apiKey: this.decryptApiKey(this.settings.provider.provider),
        toneMode: this.settings.toneMode,
      }),
      getMaskPasswordFields: () => this.settings.guardrails.maskPasswordFields,
    });

        this.dryRunCtrl.setEnabled(Boolean(this.settings.dryRun));

    this.photoEngine = new PhotoEngine({
      dataDir: path.join(app.getPath("userData"), "photo-index"),
      onProgress: (progress) => {
        const win = this.getWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send("saydone:photos-progress", progress);
        }
      },
    });

    this.engine = new NativeOsEngine({
      browserEngine: this.browserEngine,
      dryRunController: this.dryRunCtrl,
      guardrails: this.settings.guardrails,
      visionAdapter: visionService,
      nativeUiAdapter,
      photoEngine: this.photoEngine,
      profile: this.profile,
      people: {
        find: (who, app) => this.memoryStore.findPerson(who, app),
        remember: (who, app, chat) => this.memoryStore.rememberPerson(who, app, chat),
      },
    });

    this.emergencyStopCtrl = new EmergencyStopController({
      abortPipeline: (reason) => {
        this.pipeline.emergencyStop(reason);
      },
      clearPendingConfirm: () => {
        this.pendingTool = null;
        this.pendingResume = null;
        this.pendingReplay = null;
      },
      abortBrowserActions: () => {
        this.browserEngine.abortCurrentAction();
      },
      releaseBrowserKeys: () => this.browserEngine.releaseModifierKeys(),
      releaseOsKeys: () => releaseLinuxModifierKeys(),
    });
    this.engine.setAbortCheck(() => !this.emergencyStopCtrl.isEpochCurrent(this.activeCommandEpoch));
    void this.emergencyStopCtrl.initGlobalListener();
    const userDataDir = app.getPath("userData");
    this.mcpSecretStore = new McpSecretStore(
      path.join(userDataDir, "saydone-mcp-secrets.json"),
      safeStorage,
    );
    this.mcpHostServer = new SayDoneMcpHostServer({
      configPath: path.join(userDataDir, "saydone-mcp-host.json"),
      secretStore: this.mcpSecretStore,
      engine: this.engine,
      isQuestionOpen: () => Boolean(this.pipeline.getSnapshot().pendingConfirm),
      onConfirmRequired: (action) =>
        new Promise<boolean>((resolve) => {
          this.pendingHostConfirm = { id: action.id, resolve };
          this.pipeline.setPendingConfirm({
            id: action.id,
            action,
            createdAt: Date.now(),
          });
          setTimeout(() => {
            if (this.pendingHostConfirm?.id === action.id) {
              this.pendingHostConfirm = null;
              this.pipeline.setPendingConfirm(null);
              resolve(false);
            }
          }, 60_000).unref();
        }),
    });
    this.mcpManager = new McpClientManager({
      configPath: path.join(userDataDir, "saydone-mcp.json"),
      secretStore: this.mcpSecretStore,
      extraSecretProvider: () =>
        Object.keys(this.secrets)
          .map((p) => this.decryptApiKey(p as ProviderId))
          .filter((v): v is string => Boolean(v)),
      hostStatusProvider: () => this.mcpHostServer.getStatus(),
    });
    void this.mcpManager.connectEnabledServers();
    this.businessManager = new BusinessStoreManager({
      userDataPath: userDataDir,
      secretStore: this.mcpSecretStore,
    });
    void this.mcpHostServer.startIfEnabled().catch(() => undefined);

    this.pipeline.on("update", (snapshot: VoiceSessionSnapshot) => {
      const win = this.getWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send("saydone:session-update", snapshot);
      }
    });
  }

  public register(): void {
    ipcMain.handle("saydone:get-settings", () => this.settings);

    ipcMain.handle(
      "saydone:update-settings",
      (_event, patch: Partial<AppSettings>) => {
        const nextProvider = patch.provider
          ? {
              ...this.settings.provider,
              ...patch.provider,
              hasStoredKey: Boolean(
                this.secrets[patch.provider.provider ?? this.settings.provider.provider],
              ),
            }
          : this.settings.provider;

        this.settings = {
          ...this.settings,
          ...patch,
          provider: nextProvider,
          guardrails: patch.guardrails
            ? { ...this.settings.guardrails, ...patch.guardrails }
            : this.settings.guardrails,
        };
        this.engine.setGuardrails(this.settings.guardrails);
        this.dryRunCtrl.setEnabled(Boolean(this.settings.dryRun));
        this.overlayManager?.setEnabled(this.settings.followActiveTarget);
        this.savePersistedState();
        return this.settings;
      },
    );

    ipcMain.handle(
      "saydone:save-api-key",
      (_event, provider: KeyOwner, apiKey: string) => {
        const trimmed = apiKey.trim();
        if (!trimmed) return { ok: false };
        if (safeStorage.isEncryptionAvailable()) {
          const encrypted = safeStorage.encryptString(trimmed);
          this.secrets[provider] = encrypted.toString("base64");
        } else {
          this.secrets[provider] = Buffer.from(trimmed, "utf8").toString("base64");
        }
        if (this.settings.provider.provider === provider) {
          this.settings.provider.hasStoredKey = true;
        }
        this.savePersistedState();
        return { ok: true };
      },
    );

    ipcMain.handle("saydone:clear-browser-data", async () => {
      return this.browserEngine.clearBrowserData();
    });

    ipcMain.handle("saydone:clear-api-key", (_event, provider: KeyOwner) => {
      delete this.secrets[provider];
      if (this.settings.provider.provider === provider) {
        this.settings.provider.hasStoredKey = false;
      }
      this.savePersistedState();
      return { ok: true };
    });

    ipcMain.handle("saydone:saved-keys", () => Object.keys(this.secrets));

    ipcMain.handle("saydone:get-permissions", (): PermissionSnapshot => {
      return this.getPermissionSnapshot();
    });

    ipcMain.handle(
      "saydone:request-permission",
      async (
        _event,
        kind: "microphone" | "accessibility" | "screenRecording",
      ): Promise<PermissionSnapshot> => {
        if (process.platform === "darwin") {
          if (kind === "microphone") {
            const status = systemPreferences.getMediaAccessStatus("microphone");
            if (status === "not-determined") {
              await systemPreferences.askForMediaAccess("microphone").catch(() => false);
            } else if (status === "denied" || status === "restricted") {
              void shell.openExternal(
                "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
              );
            }
          } else if (kind === "accessibility") {
            systemPreferences.isTrustedAccessibilityClient(true);
            void shell.openExternal(
              "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
            );
          } else if (kind === "screenRecording") {
            void shell.openExternal(
              "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
            );
          }
        }
        return this.getPermissionSnapshot();
      },
    );

    ipcMain.handle("saydone:get-session", () => this.pipeline.getSnapshot());
    ipcMain.handle("saydone:start-listening", () => this.startListening());
    ipcMain.handle("saydone:stop-listening", () => this.pipeline.stopListening());
    ipcMain.handle("saydone:trigger-barge-in", () => {
      this.beginRecording();
      return this.pipeline.triggerBargeIn();
    });
    ipcMain.handle("saydone:emergency-stop", () =>
      this.emergencyStopCtrl.trigger("button"),
    );
    ipcMain.handle("saydone:get-emergency-stop-status", () =>
      this.emergencyStopCtrl.getStatus(),
    );
    registerProfileIpc(this.profile, this.getWindow);
    ipcMain.handle("saydone:memory-get", () => this.memoryStore.getSnapshot());
    ipcMain.handle("saydone:memory-set-enabled", (_e, enabled: boolean) =>
      this.memoryStore.setEnabled(enabled),
    );
    ipcMain.handle("saydone:memory-add", (_e, input) =>
      this.memoryStore.addEntry(input),
    );
    ipcMain.handle("saydone:memory-update", (_e, id: string, patch) =>
      this.memoryStore.updateEntry(id, patch),
    );
    ipcMain.handle("saydone:memory-delete", (_e, id: string) =>
      this.memoryStore.deleteEntry(id),
    );
    ipcMain.handle("saydone:memory-clear", () => this.memoryStore.clearAll());
    ipcMain.handle("saydone:recordings-get", () => this.recorderStore.getStatus());
    ipcMain.handle("saydone:recordings-start", () => this.recorderStore.startRecording());
    ipcMain.handle("saydone:recordings-stop", (_e, name: string, description?: string) =>
      this.recorderStore.stopAndSave(name, description),
    );
    ipcMain.handle("saydone:recordings-cancel", () => this.recorderStore.cancelRecording());
    ipcMain.handle("saydone:recordings-delete", (_e, id: string) =>
      this.recorderStore.deleteRecording(id),
    );
    ipcMain.handle("saydone:recordings-replay", (_e, id: string, params?: Record<string, string>) =>
      this.runRecordingReplay(id, params),
    );
    ipcMain.handle("saydone:schedules-get", () => this.scheduleManager.getSnapshot());
    ipcMain.handle("saydone:schedules-create", (_e, input) =>
      this.scheduleManager.createSchedule(input),
    );
    ipcMain.handle("saydone:schedules-pause", (_e, id: string, paused: boolean) =>
      this.scheduleManager.setPaused(id, paused),
    );
    ipcMain.handle("saydone:schedules-delete", (_e, id: string) =>
      this.scheduleManager.deleteSchedule(id),
    );
    ipcMain.handle("saydone:set-orbit-state", (_e, state: OrbitState) =>
      this.pipeline.setState(state),
    );

    ipcMain.handle("saydone:update-waveform", (_e, levels: number[]) => {
      this.pipeline.updateWaveform(levels);
    });

    ipcMain.handle("saydone:submit-command", async (_e, text: string) => {
      const typed = String(text ?? "").trim();
      if (!typed) return this.pipeline.getSnapshot();
      this.commandWasSpoken = false;
      return this.answerOrCommand(typed, this.pipeline.getSnapshot().pendingConfirm?.id ?? null);
    });

    ipcMain.handle(
      "saydone:transcribe-early",
      (_e, id: number, audioBase64: string, mimeType: string) => {
        this.earlyTranscript?.abort.abort();
        this.earlyTranscript = null;
        // Without a key the computer does the work: going through a long recording at every pause would only delay it.
        if (audioBase64.length > 1_300_000 && this.speechService("listen") === "computer") return;
        const abort = new AbortController();
        const text = this.transcribe(audioBase64, mimeType, abort.signal);
        text.catch(() => {});
        this.earlyTranscript = { id, text, abort };
      },
    );

    ipcMain.handle(
      "saydone:submit-audio",
      async (_e, audioBase64: string, mimeType: string, earlyId?: number) =>
        (await this.submitAudio(audioBase64, mimeType, earlyId)).session,
    );

    registerPhotoIpc({
      engine: this.photoEngine,
      getWindow: this.getWindow,
    });

    registerMcpIpc({
      manager: this.mcpManager,
      hostServer: this.mcpHostServer,
      getWindow: this.getWindow,
    });
    registerBusinessIpc(this.businessManager);

    ipcMain.handle("saydone:resolve-confirm", (_e, id: string, approved: boolean) => {
      this.commandWasSpoken = false;
      return this.resolveConfirm(id, approved);
    });

    ipcMain.handle(
      "saydone:target-highlight",
      (_e, payload: TargetHighlightPayload) => {
        if (this.settings.followActiveTarget) {
          this.overlayManager?.highlight(payload);
        }
      },
    );

    ipcMain.handle("saydone:target-clear", () => {
      this.overlayManager?.clear();
    });

    ipcMain.handle("saydone:resize-window", (_e, width: unknown, height: unknown) => {
      const win = this.getWindow();
      if (!win || win.isDestroyed()) return;
      void width;
      const cur = win.getBounds();
      const work = screen.getDisplayMatching(cur).workArea;
      if (this.settingsWindowOpen) {
        // Settings height follows its content until the user resizes it by hand.
        if (this.settingsUserSized) return;
        const h = Math.max(SETTINGS_MIN.height, Number(height) || 0);
        this.ignoreResizeUntil = Date.now() + 800;
        win.setBounds(clampRect({ ...cur, height: h }, work, SETTINGS_MIN), false);
        return;
      }
      // Remember the HUD's normal top so it returns there after a long answer shrinks again.
      if (cur.height <= HUD_SIZE.height || this.hudAnchorY === null) this.hudAnchorY = cur.y;
      win.setBounds(hudBounds({ ...cur, y: this.hudAnchorY }, Number(height), work), false);
    });

    ipcMain.handle("saydone:set-settings-open", (_e, open: unknown) => {
      const win = this.getWindow();
      if (!win || win.isDestroyed()) return;
      if (open === true && !this.settingsWindowOpen) {
        this.settingsWindowOpen = true;
        const cur = win.getBounds();
        this.hudBoundsBeforeSettings = { ...cur, y: this.hudAnchorY ?? cur.y, height: HUD_SIZE.height };
        const work = screen.getDisplayMatching(cur).workArea;
        const remembered = this.readWindowState().settings;
        this.settingsUserSized = Boolean(remembered);
        const b = settingsBounds(cur, work, remembered);
        this.ignoreResizeUntil = Date.now() + 800;
        win.setResizable(true);
        win.setMinimumSize(Math.min(SETTINGS_MIN.width, b.width), Math.min(SETTINGS_MIN.height, b.height));
        win.setBounds(b, false);
        const onResized = () => {
          if (!this.settingsWindowOpen || win.isDestroyed() || Date.now() < this.ignoreResizeUntil) return;
          this.settingsUserSized = true;
          const nb = win.getBounds();
          this.writeWindowState({ settings: { width: nb.width, height: nb.height } });
        };
        this.settingsResizeListener = onResized;
        win.on("resized", onResized);
      } else if (open === false && this.settingsWindowOpen) {
        this.settingsWindowOpen = false;
        if (this.settingsResizeListener) win.removeListener("resized", this.settingsResizeListener);
        this.settingsResizeListener = null;
        const prev = this.hudBoundsBeforeSettings ?? win.getBounds();
        const work = screen.getDisplayMatching(prev).workArea;
        win.setMinimumSize(1, 1);
        this.ignoreResizeUntil = Date.now() + 800;
        win.setBounds(clampRect({ ...prev, width: HUD_SIZE.width, height: Math.max(HUD_SIZE.height, prev.height) }, work, HUD_SIZE), false);
        win.setResizable(false);
      }
    });
  }

  public handleWindowEscPress(isAutoRepeat = false): Promise<boolean> {
    return this.emergencyStopCtrl.handleEscPress(isAutoRepeat);
  }

  public triggerEmergencyStop(source: "double_esc" | "button" | "instant_command" | "api" = "api") {
    return this.emergencyStopCtrl.trigger(source);
  }

  public async runRecordingReplay(
    recordingId: string,
    params: Record<string, string> = {},
    startIndex = 0,
    approvedCurrentStep = false,
  ) {
    const rec = this.recorderStore.getRecording(recordingId);
    if (!rec) {
      return {
        status: "error" as const,
        recordingId,
        completedSteps: 0,
        totalSteps: 0,
        error: "Recording not found.",
      };
    }
    const epoch = this.emergencyStopCtrl.getEpoch();
    this.activeCommandEpoch = epoch;
    this.pipeline.setTranscript(`Replay: ${rec.name}`);
    this.pipeline.setState("acting");
    const res = await replayBrowserRecording({
      recording: rec,
      params,
      startIndex,
      approvedCurrentStep,
      engine: this.engine,
      browserEngine: this.browserEngine,
      isAborted: () => !this.emergencyStopCtrl.isEpochCurrent(epoch),
    });
    if (res.status === "needs_confirm" && res.pendingAction && typeof res.nextStepIndex === "number") {
      this.pendingReplay = {
        recordingId,
        params,
        nextStepIndex: res.nextStepIndex,
        pendingAction: res.pendingAction,
      };
      this.requestConfirm(res.pendingAction, rec.name);
    } else if (res.status === "completed") {
      this.pipeline.markDone(`Replayed ${res.completedSteps}/${res.totalSteps} step(s).`);
    } else if (res.status !== "aborted") {
      this.pipeline.markDone(res.error ?? `Replay ${res.status}.`);
    }
    return res;
  }

  private startListening(): VoiceSessionSnapshot {
    if (this.speechService("listen") === "computer") warmUpLocalSpeech();
    this.beginRecording();
    return this.pipeline.startListening();
  }

  private beginRecording(): void {
    this.recordingId += 1;
    this.recordingConfirmId = this.pipeline.getSnapshot().pendingConfirm?.id ?? null;
  }

  private transcribe(
    audioBase64: string,
    mimeType: string,
    signal?: AbortSignal,
    language = this.settings.language,
  ): Promise<string> {
    const stt = this.listener();
    return stt.transcribe(new Uint8Array(Buffer.from(audioBase64, "base64")), language, mimeType, signal);
  }

  /** Turns a finished recording into a command, or into the answer to the question on screen. */
  private async submitAudio(
    audioBase64: string,
    mimeType: string,
    earlyId?: number,
    language?: string,
  ): Promise<{ transcript: string; session: VoiceSessionSnapshot }> {
    const recordingId = this.recordingId;
    const confirmId = this.recordingConfirmId;
    const epoch = this.emergencyStopCtrl.getEpoch();
    const isCurrent = () =>
      recordingId === this.recordingId && this.emergencyStopCtrl.isEpochCurrent(epoch);

    const early = this.earlyTranscript;
    this.earlyTranscript = null;
    this.pipeline.setState("thinking");
    let transcript = "";
    try {
      if (early && early.id === earlyId) {
        transcript = await early.text.catch(() => "");
      } else {
        early?.abort.abort();
      }
      if (!transcript && isCurrent()) {
        transcript = await this.transcribe(audioBase64, mimeType, undefined, language);
      }
    } catch (err) {
      if (!isCurrent()) return { transcript: "", session: this.pipeline.getSnapshot() };
      const reason = `STT unavailable: ${err instanceof Error ? err.message : String(err)}`;
      return { transcript: "", session: this.finishWithoutCommand(reason) };
    }
    // Stopped, or a newer recording has begun: what was said earlier must not run now.
    if (!isCurrent()) return { transcript, session: this.pipeline.getSnapshot() };
    if (!transcript) {
      return { transcript, session: this.finishWithoutCommand("Heard silence — try speaking again.") };
    }

    this.commandWasSpoken = true;
    const pending = this.pipeline.getSnapshot().pendingConfirm;
    if (!pending && confirmId) {
      // An answer to a question that has closed meanwhile is not a new command.
      return { transcript, session: this.pipeline.markDone("That question is already closed.") };
    }
    return { transcript, session: await this.answerOrCommand(transcript, confirmId) };
  }

  /** Words are an answer while a question is open, a correction of the message it is about, or a new command. */
  private async answerOrCommand(words: string, confirmId: string | null): Promise<VoiceSessionSnapshot> {
    const pending = this.pipeline.getSnapshot().pendingConfirm;
    if (!pending) return this.handleCommand(words);
    const answer = parseSpokenConfirm(
      words,
      pending.action.risk === "critical",
      pending.action.tool === "message_send" ? [pending.action.payload.who, pending.action.payload.chat].map((n) => String(n ?? "")) : [],
    );
    if (answer === "yes" && pending.id === confirmId) return this.resolveConfirm(pending.id, true);
    const more = words.trim().split(/\s+/).length > 2;
    // "No, write that we meet at six": the old message is dropped and a new one is made and asked about again.
    if (pending.action.tool === "message_send" && this.pendingTool?.id === pending.id && more) {
      await this.resolveConfirm(pending.id, false);
      this.pipeline.setAssistantReply("");
      return this.handleCommand(words);
    }
    if (answer === "no") {
      this.note(words, "Cancelled. Nothing was done.");
      return this.resolveConfirm(pending.id, false);
    }
    return this.finishWithoutCommand(
      `Heard “${words.slice(0, 80)}”. Answer the question first: ` +
        (pending.action.risk === "critical" ? "say “confirm” or “no”." : "say “yes” or “no”."),
    );
  }

  /** The last few exchanges, so that "send it to him too" is understood. Kept in memory only, for a quarter of an hour. */
  private recall(): ChatMessage[] {
    const since = Date.now() - 15 * 60_000;
    this.talk = this.talk.filter((t) => t.at > since).slice(-8);
    return this.talk.flatMap((t) => [
      { role: "user" as const, content: t.said },
      { role: "assistant" as const, content: t.answered },
    ]);
  }

  private note(said: string, answered: string): void {
    this.talk.push({ at: Date.now(), said: said.slice(0, 1500), answered: answered.slice(0, 1500) || "-" });
  }

  /** Shows a message without dropping a confirmation that still waits for an answer. */
  private finishWithoutCommand(message: string): VoiceSessionSnapshot {
    if (!this.pipeline.getSnapshot().pendingConfirm) return this.pipeline.markDone(message);
    this.pipeline.setAssistantReply(message, "tier4_confirm_guard");
    return this.pipeline.setState("confirm");
  }

  private requestConfirm(action: ProposedAction, command: string): void {
    this.pipeline.setPendingConfirm({ id: action.id, action, createdAt: Date.now() });
    if (this.commandWasSpoken) void this.askConfirmAloud(action, command);
  }

  /** Someone who gave the command by voice can also answer by voice. */
  private async askConfirmAloud(action: ProposedAction, command: string): Promise<void> {
    const signal = this.pipeline.createTurnAbortSignal();
    const tts = this.speaker();
    const question = spokenConfirmQuestion(command, action.target, action.risk === "critical");
    const [out] = await Promise.all([
      tts.speak(question, this.settings.voiceSlug, signal).catch(() => null),
      // Without a system voice this returns at once, and the window, still busy with the command, would miss the call to listen.
      new Promise((resolve) => setTimeout(resolve, 400)),
    ]);
    if (!signal.aborted) this.pipeline.awaitSpokenAnswer(action.id, out?.audioBase64 ?? null);
  }

  private async resolveConfirm(id: string, approved: boolean): Promise<VoiceSessionSnapshot> {
    if (this.pendingHostConfirm && this.pendingHostConfirm.id === id) {
      const pending = this.pendingHostConfirm;
      this.pendingHostConfirm = null;
      this.pipeline.setPendingConfirm(null);
      pending.resolve(approved);
      return this.pipeline.markDone(
        approved ? "Approved external MCP action." : "Denied external MCP action.",
      );
    }

    // A second click on a question that is already answered must not stop the work it started.
    if (this.pendingReplay?.pendingAction.id !== id && this.pendingTool?.id !== id) {
      if (this.pipeline.getSnapshot().pendingConfirm?.id === id) this.pipeline.setPendingConfirm(null);
      return this.pipeline.getSnapshot();
    }

    // Stops the question if it is still being read out.
    this.pipeline.createTurnAbortSignal();

    if (this.pendingReplay && this.pendingReplay.pendingAction.id === id) {
      const replayState = this.pendingReplay;
      this.pendingReplay = null;
      if (!approved) {
        this.pipeline.setPendingConfirm(null);
        return this.pipeline.markDone("Replay cancelled — nothing was sent or changed.");
      }
      this.pipeline.setPendingConfirm(null);
      this.pipeline.setState("acting");
      const res = await this.runRecordingReplay(
        replayState.recordingId,
        replayState.params,
        replayState.nextStepIndex,
        true,
      );
      if (res.status === "needs_confirm") return this.pipeline.getSnapshot();
      return this.pipeline.markDone(
        res.status === "completed"
          ? `Replayed ${res.completedSteps}/${res.totalSteps} step(s).`
          : res.error ?? `Replay ${res.status}.`,
      );
    }

    if (!this.pendingTool || this.pendingTool.id !== id) {
      this.pipeline.setPendingConfirm(null);
      this.pendingResume = null;
      return this.pipeline.getSnapshot();
    }
    const tool = this.pendingTool;
    const resumeState = this.pendingResume;
    this.pendingTool = null;
    this.pendingResume = null;

    if (!approved) {
      this.pipeline.setPendingConfirm(null);
      return this.pipeline.markDone("Cancelled — nothing was sent or changed.");
    }

    this.pipeline.setPendingConfirm(null);
    this.pipeline.setState("acting");

    if (resumeState) {
      const epoch = this.emergencyStopCtrl.getEpoch();
      this.activeCommandEpoch = epoch;
      const signal = this.pipeline.createTurnAbortSignal();
      const apiKey = this.decryptApiKey(this.settings.provider.provider);
      try {
        const resumed = await resumeAgentTurn({
          resumeState,
          approved: true,
          llm: {
            config: this.settings.provider,
            apiKey,
            toneMode: this.settings.toneMode,
            systemNote: this.turnSystemNote,
            signal,
            onStatus: (status) => {
              if (!signal.aborted) {
                this.pipeline.setAssistantReply(status);
              }
            },
          },
          engine: this.engine,
          tools: [...DEFAULT_OS_TOOLS, ...this.mcpManager.getAgentTools(), ...this.businessManager.getAgentTools()],
          extraToolDispatcher: async (callInput, opts) => {
            const bizRes = await this.businessManager.dispatchTool(callInput, {
              approvedByUser: opts?.approvedByUser,
              signal: opts?.signal,
            });
            if (bizRes) return bizRes;
            return this.mcpManager.dispatchTool(callInput, {
              approvedByUser: opts?.approvedByUser,
              signal: opts?.signal,
              guardrails: this.settings.guardrails,
            });
          },
          onTextDelta: (delta) => {
            if (!signal.aborted) {
              this.pipeline.setAssistantReply(
                this.profile.reveal((this.pipeline.getSnapshot().assistantReply + delta).slice(-180)),
              );
            }
          },
        });
        if (signal.aborted || resumed.stoppedReason === "aborted") {
          return this.pipeline.getSnapshot();
        }
        if (resumed.pendingConfirm?.proposedAction) {
          const pa = resumed.pendingConfirm.proposedAction;
          this.pendingTool = {
            id: pa.id,
            tool: pa.tool,
            title: pa.title,
            target: pa.target,
            summary: pa.summary,
            payload: pa.payload,
          };
          this.pendingResume = resumed.resumeState ?? null;
          this.requestConfirm(pa, this.pipeline.getSnapshot().transcript);
          return this.pipeline.getSnapshot();
        }
        const reply = resumed.replyText.trim() || `Done — ${tool.title ?? tool.tool} completed.`;
        this.note("(The user said yes.)", reply + madeFiles(resumed.toolResults));
        return this.finishWithTts(reply);
      } catch (err) {
        if (signal.aborted || !this.emergencyStopCtrl.isEpochCurrent(epoch)) return this.pipeline.getSnapshot();
        const msg = err instanceof Error ? err.message : String(err);
        return this.pipeline.markDone(`Stopped after confirm: ${msg.slice(0, 120)}`);
      }
    }

    const bizRes = await this.businessManager.dispatchTool(tool, {
      approvedByUser: true,
    });
    const mcpRes =
      bizRes ??
      (await this.mcpManager.dispatchTool(tool, {
        approvedByUser: true,
        guardrails: this.settings.guardrails,
      }));
    const result = mcpRes ?? (await this.engine.dispatch(tool, { approvedByUser: true }));
    const reply =
      result.status === "executed"
        ? `Done — ${tool.title ?? tool.tool} completed.`
        : `Stopped: ${result.error ?? "action could not run"}`;
    return this.finishWithTts(reply);
  }

  private async handleCommand(text: string): Promise<VoiceSessionSnapshot> {
    const epoch = this.emergencyStopCtrl.getEpoch();
    this.activeCommandEpoch = epoch;
    if (this.dryRunCtrl.isEnabled()) {
      this.dryRunCtrl.clearPlan();
    }
    // Feature 3: Instant local commands (EN & RU, exact-intent only, zero LLM round-trip)
    const instantMatch = parseInstantCommand(text);
    if (instantMatch) {
      this.pipeline.setTranscript(text);
      if (instantMatch.kind !== "stop") {
        this.pipeline.setState("acting");
      }
      try {
        const res = await executeInstantCommand(instantMatch, {
          browserEngine: this.browserEngine,
          dryRunController: this.dryRunCtrl,
          onStop: async () => {
            await this.emergencyStopCtrl.trigger("instant_command");
          },
        });
        this.lastInstantResult = res;
        if (instantMatch.kind === "stop") {
          return this.pipeline.getSnapshot();
        }
        return this.pipeline.markDone(res.reply);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return this.pipeline.markDone(`Instant command failed: ${msg.slice(0, 120)}`);
      }
    }
    this.lastInstantResult = null;

    const signal = this.pipeline.createTurnAbortSignal();
    this.pipeline.setTranscript(text);
    this.pipeline.setState("thinking");

    const apiKey = this.decryptApiKey(this.settings.provider.provider);

    const openPage = await this.browserEngine.openPageUrl();
    if (signal.aborted) return this.pipeline.getSnapshot();

    const systemNote = [
      this.dryRunCtrl.isEnabled() ? DRY_RUN_SYSTEM_NOTE : "",
      openPage ? `Open in the browser now: ${JSON.stringify(openPage.split(/[?#]/)[0].slice(0, 200))}. "Here", "this page", "this site" and "this shop" mean it: work there with browser_form_read or browser_snapshot, do not go to another address.` : "",
      this.memoryStore.buildPromptContext(),
      this.profile.buildPromptContext(),
      this.businessManager.buildSystemPromptNote() ?? "",
    ].filter(Boolean).join("\n\n") || undefined;
    this.turnSystemNote = systemNote;

    try {
      const turn = await runAgentTurn({
        llm: {
          config: this.settings.provider,
          apiKey,
          toneMode: this.settings.toneMode,
          messages: [...this.recall(), { role: "user", content: text }],
          systemNote,
          signal,
          onStatus: (status) => {
            if (!signal.aborted) {
              this.pipeline.setAssistantReply(status);
            }
          },
        },
        engine: this.engine,
        tools: [...DEFAULT_OS_TOOLS, ...this.mcpManager.getAgentTools(), ...this.businessManager.getAgentTools()],
        extraToolDispatcher: async (callInput, opts) => {
          const bizRes = await this.businessManager.dispatchTool(callInput, {
            approvedByUser: opts?.approvedByUser,
            signal: opts?.signal,
          });
          if (bizRes) return bizRes;
          return this.mcpManager.dispatchTool(callInput, {
            approvedByUser: opts?.approvedByUser,
            signal: opts?.signal,
            guardrails: this.settings.guardrails,
          });
        },
        onTextDelta: (delta) => {
          if (!signal.aborted) {
            this.pipeline.setAssistantReply(
              this.profile.reveal((this.pipeline.getSnapshot().assistantReply + delta).slice(-180)),
            );
          }
        },
      });

      if (signal.aborted || !this.emergencyStopCtrl.isEpochCurrent(epoch)) return this.pipeline.getSnapshot();

      if (turn.pendingConfirm?.proposedAction) {
        const pa = turn.pendingConfirm.proposedAction;
        this.pendingTool = {
          id: pa.id,
          tool: pa.tool,
          title: pa.title,
          target: pa.target,
          summary: pa.summary,
          payload: pa.payload,
        };
        this.pendingResume = turn.resumeState ?? null;
        this.note(text, `(Waiting for the user's yes, not done yet: ${pa.tool} ${JSON.stringify(pa.payload).slice(0, 1200)})`);
        this.requestConfirm(pa, this.pipeline.getSnapshot().transcript);
        return this.pipeline.getSnapshot();
      }

      const reply = turn.replyText.trim() || (turn.toolResults.some((r) => r.status === "executed")
        ? "Completed via native OS engine."
        : "I could not do this, so nothing was changed. Please say it another way.");
      this.note(text, reply + madeFiles(turn.toolResults));
      if (this.memoryStore.isEnabled() && !this.dryRunCtrl.isEnabled()) {
        this.memoryStore.addEntry({
          category: "recent_task",
          title: text.slice(0, 60),
          content: `${text.slice(0, 120)} -> ${reply.slice(0, 160)}`,
          userApproved: false,
        });
      }
      return this.finishWithTts(reply);
    } catch (err) {
      if (signal.aborted || !this.emergencyStopCtrl.isEpochCurrent(epoch)) return this.pipeline.getSnapshot();
      const msg = err instanceof Error ? err.message : String(err);
      return this.pipeline.markDone(`Provider offline or unconfigured: ${msg.slice(0, 120)}`);
    }
  }

  private async finishWithTts(text: string): Promise<VoiceSessionSnapshot> {
    // The AI names saved details only by their field; the person hears and reads the real ones.
    const reply = this.profile.reveal(text);
    const signal = this.pipeline.createTurnAbortSignal();
    // The text is ready now; speech takes a moment longer.
    this.pipeline.setAssistantReply(reply);
    const answers = this.settings.answers ?? "same";
    if (answers === "text" || (answers === "same" && !this.commandWasSpoken)) return this.pipeline.markDone(reply, null);
    const tts = this.speaker();
    try {
      const out = await tts.speak(reply, this.settings.voiceSlug, signal);
      if (signal.aborted) return this.pipeline.getSnapshot();
      return this.pipeline.markDone(reply, out?.audioBase64 ?? null);
    } catch {
      return this.pipeline.markDone(reply, null);
    }
  }

  public getPermissionSnapshot(): PermissionSnapshot {
    if (process.platform === "darwin") {
      return mapDarwinPermissions({
        microphoneStatus: systemPreferences.getMediaAccessStatus("microphone"),
        screenStatus: systemPreferences.getMediaAccessStatus("screen"),
        accessibilityTrusted: systemPreferences.isTrustedAccessibilityClient(false),
        hotkeyRegistered: this.isHotkeyRegistered(),
        hotkey: this.settings.hotkey,
      });
    }
    return {
      microphone: "granted",
      accessibility: "granted",
      screenRecording: "granted",
      hotkeyRegistered: this.isHotkeyRegistered(),
      hotkey: this.settings.hotkey,
    };
  }

  public getE2eApi() {
    return {
      getSettings: () => this.settings,
      updateSettings: (patch: Partial<AppSettings>) => {
        const nextProvider = patch.provider
          ? {
              ...this.settings.provider,
              ...patch.provider,
              hasStoredKey: Boolean(
                this.secrets[patch.provider.provider ?? this.settings.provider.provider],
              ),
            }
          : this.settings.provider;
        this.settings = {
          ...this.settings,
          ...patch,
          provider: nextProvider,
          guardrails: patch.guardrails
            ? { ...this.settings.guardrails, ...patch.guardrails }
            : this.settings.guardrails,
        };
        this.engine.setGuardrails(this.settings.guardrails);
        this.dryRunCtrl.setEnabled(Boolean(this.settings.dryRun));
        this.overlayManager?.setEnabled(this.settings.followActiveTarget);
        this.savePersistedState();
        return this.settings;
      },
      saveApiKey: (provider: ProviderId, apiKey: string) => {
        const trimmed = apiKey.trim();
        if (!trimmed) return { ok: false, encrypted: false };
        const encrypted = safeStorage.isEncryptionAvailable();
        if (encrypted) {
          this.secrets[provider] = safeStorage.encryptString(trimmed).toString("base64");
        } else {
          this.secrets[provider] = Buffer.from(trimmed, "utf8").toString("base64");
        }
        if (this.settings.provider.provider === provider) {
          this.settings.provider.hasStoredKey = true;
        }
        this.savePersistedState();
        return { ok: true, encrypted };
      },
      decryptApiKey: (provider: ProviderId) => this.decryptApiKey(provider),
      getPermissions: () => this.getPermissionSnapshot(),
      getSession: () => this.pipeline.getSnapshot(),
      submitCommand: (text: string) => this.handleCommand(text),
      startListening: () => this.startListening(),
      submitAudio: (audioBase64: string, mimeType: string, language?: string) =>
        this.submitAudio(audioBase64, mimeType, undefined, language),
      testTts: async (text: string, abortAfterMs?: number) => {
        const prevDisable = process.env.SAYDONE_DISABLE_TTS;
        delete process.env.SAYDONE_DISABLE_TTS;
        const controller = new AbortController();
        const t0 = Date.now();
        let timer: ReturnType<typeof setTimeout> | null = null;
        if (typeof abortAfterMs === "number" && abortAfterMs > 0) {
          timer = setTimeout(() => controller.abort(), abortAfterMs);
        }
        try {
          const tts = this.speaker();
          await tts.speak(text, this.settings.voiceSlug, controller.signal);
          return { ok: true, aborted: controller.signal.aborted, elapsedMs: Date.now() - t0 };
        } finally {
          if (timer) clearTimeout(timer);
          if (prevDisable !== undefined) process.env.SAYDONE_DISABLE_TTS = prevDisable;
        }
      },
      triggerBargeIn: () => this.pipeline.triggerBargeIn(),
      emergencyStop: (source: "double_esc" | "button" | "instant_command" | "api" = "api") =>
        this.emergencyStopCtrl.trigger(source),
      getEmergencyStopStatus: () => this.emergencyStopCtrl.getStatus(),
      getDryRunPlan: () => this.dryRunCtrl.getPlan(),
      getLastInstantResult: () => this.lastInstantResult,
      profile: {
        get: () => this.profile.getSnapshot(),
        update: (patch: Parameters<ProfileStore["update"]>[0]) => this.profile.update(patch),
      },
      schedules: {
        get: () => this.scheduleManager.getSnapshot(),
        create: (input: Parameters<ScheduleManager["createSchedule"]>[0]) =>
          this.scheduleManager.createSchedule(input),
        setPaused: (id: string, paused: boolean) => this.scheduleManager.setPaused(id, paused),
        delete: (id: string) => this.scheduleManager.deleteSchedule(id),
        runNow: (id: string) => this.scheduleManager.runNow(id),
        tick: () => this.scheduleManager.tick(),
      },
      recordings: {
        get: () => this.recorderStore.getStatus(),
        start: () => this.recorderStore.startRecording(),
        recordStep: (step: Parameters<BrowserRecorderStore["recordStep"]>[0], currentUrl?: string) =>
          this.recorderStore.recordStep(step, currentUrl),
        stopAndSave: (name: string, description?: string) =>
          this.recorderStore.stopAndSave(name, description),
        save: (input: Parameters<BrowserRecorderStore["saveRecording"]>[0]) =>
          this.recorderStore.saveRecording(input),
        delete: (id: string) => this.recorderStore.deleteRecording(id),
        replay: (id: string, params?: Record<string, string>) => this.runRecordingReplay(id, params),
      },
      memory: {
        get: () => this.memoryStore.getSnapshot(),
        setEnabled: (enabled: boolean) => this.memoryStore.setEnabled(enabled),
        add: (input: Parameters<LocalMemoryStore["addEntry"]>[0]) => this.memoryStore.addEntry(input),
        update: (id: string, patch: Parameters<LocalMemoryStore["updateEntry"]>[1]) => this.memoryStore.updateEntry(id, patch),
        delete: (id: string) => this.memoryStore.deleteEntry(id),
        clear: () => this.memoryStore.clearAll(),
        buildPromptContext: () => this.memoryStore.buildPromptContext(),
      },
      handleEscPress: (isAutoRepeat = false) => this.emergencyStopCtrl.handleEscPress(isAutoRepeat),
      resolveConfirm: (id: string, approved: boolean) => this.resolveConfirm(id, approved),
      dispatchTool: (tool: ToolCallInput, opts?: { approvedByUser?: boolean }) =>
        this.engine.dispatch(tool, opts),
      getOverlayState: () => ({
        store: this.overlayManager?.store.getState() ?? null,
        bounds: this.overlayManager?.getCurrentBounds() ?? null,
        displays: screen.getAllDisplays().map((d) => ({
          id: d.id,
          bounds: d.bounds,
          workArea: d.workArea,
          scaleFactor: d.scaleFactor,
        })),
      }),
      browserEngine: this.browserEngine,
    };
  }

  public async dispose(): Promise<void> {
    this.scheduleManager.stop();
    this.emergencyStopCtrl.dispose();
    this.overlayManager?.destroy();
    await Promise.allSettled([
      this.mcpManager.dispose(),
      this.mcpHostServer.stop(),
      this.browserEngine.close(),
    ]);
  }

  private createScreenCaptureProvider(nativeUiAdapter?: NativeUiAdapter): ScreenCaptureProvider {
    if (process.platform === "linux") {
      return new LinuxX11CaptureProvider({
        getPasswordBounds: nativeUiAdapter
          ? async (_win, signal) => {
              const tree = await nativeUiAdapter.getElementTree({ signal });
              return {
                bounds: tree.passwordFieldBounds,
                hasUnmaskable: tree.hasUnmaskablePasswordField,
              };
            }
          : undefined,
      });
    }

    // Electron cross-platform capture provider (prefers active window via desktopCapturer)
    return {
      getActiveWindow: async (): Promise<CapturedWindowInfo | null> => {
        try {
          const activeRes = await this.engine.dispatch({
            id: `active_win_${Date.now()}`,
            tool: "active_window_read",
            payload: {},
          });
          const activeApp =
            activeRes.status === "executed" &&
            activeRes.output &&
            typeof activeRes.output === "object" &&
            "activeApp" in activeRes.output
              ? String((activeRes.output as { activeApp?: string }).activeApp ?? "").trim()
              : "";
          if (!activeApp) return null;
          const primary = screen.getPrimaryDisplay();
          return {
            appName: activeApp,
            windowTitle: activeApp,
            bounds: { ...primary.bounds },
            scaleFactor: primary.scaleFactor,
          };
        } catch {
          return null;
        }
      },
      captureActiveWindow: async (options): Promise<ScreenCaptureResult> => {
        const activeRes = await this.engine.dispatch({
          id: `active_win_${Date.now()}`,
          tool: "active_window_read",
          payload: {},
        });
        const activeApp =
          activeRes.status === "executed" &&
          activeRes.output &&
          typeof activeRes.output === "object" &&
          "activeApp" in activeRes.output
            ? String((activeRes.output as { activeApp?: string }).activeApp ?? "").trim()
            : "";

        const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const activeInfo: CapturedWindowInfo = {
          appName: activeApp,
          windowTitle: activeApp,
          bounds: { ...display.bounds },
          scaleFactor: display.scaleFactor,
        };

        const sens = checkSensitiveSurface({
          appName: activeInfo.appName,
          windowTitle: activeInfo.windowTitle,
        });
        if (sens.blocked) {
          throw new Error(sens.reason ?? "Blocked (fail-closed): sensitive surface detected.");
        }
        if (options?.expectedWindow && !matchesExpectedWindow(activeInfo, options.expectedWindow)) {
          throw new Error(
            `Wrong active window: expected "${options.expectedWindow}", but active window is "${activeInfo.windowTitle || activeInfo.appName}".`,
          );
        }

        const thumbSize = {
          width: Math.min(1920, Math.round(display.bounds.width * display.scaleFactor)),
          height: Math.min(1080, Math.round(display.bounds.height * display.scaleFactor)),
        };

        // Prefer matching window source first, fall back to active display source
        const windowSources = await desktopCapturer.getSources({
          types: ["window"],
          thumbnailSize: thumbSize,
        });
        const matchedWindow = activeApp
          ? windowSources.find((s) => s.name.toLowerCase().includes(activeApp.toLowerCase()))
          : undefined;

        if (matchedWindow && !matchedWindow.thumbnail.isEmpty()) {
          const png = matchedWindow.thumbnail.toPNG();
          const sz = matchedWindow.thumbnail.getSize();
          return {
            png,
            imageWidth: sz.width,
            imageHeight: sz.height,
            captureBounds: { ...display.bounds },
            boundsSpace: "logical",
            scaleFactor: display.scaleFactor,
            scope: "window",
            activeWindow: { ...activeInfo, windowTitle: matchedWindow.name || activeInfo.windowTitle },
          };
        }

        const screenSources = await desktopCapturer.getSources({
          types: ["screen"],
          thumbnailSize: thumbSize,
        });
        const matchedDisplay =
          screenSources.find((s) => s.display_id === String(display.id)) ?? screenSources[0];
        if (!matchedDisplay || matchedDisplay.thumbnail.isEmpty()) {
          throw new Error("Screen capture returned no display image.");
        }
        const png = matchedDisplay.thumbnail.toPNG();
        const sz = matchedDisplay.thumbnail.getSize();
        return {
          png,
          imageWidth: sz.width,
          imageHeight: sz.height,
          captureBounds: { ...display.bounds },
          boundsSpace: "logical",
          scaleFactor: display.scaleFactor,
          scope: "display",
          activeWindow: activeInfo,
        };
      },
    };
  }

  private speechService(job: "listen" | "speak") {
    return resolveSpeech(this.settings.speech?.[job], (p) => Boolean(this.decryptApiKey(p)));
  }

  private listener(): WhisperSttAdapter {
    const service = this.speechService("listen");
    return service === "computer"
      ? new WhisperSttAdapter()
      : new WhisperSttAdapter({ service, apiKey: this.decryptApiKey(service) });
  }

  private speaker(): SystemTtsAdapter {
    const service = this.speechService("speak");
    return service === "computer" || !isSpeaking(service)
      ? new SystemTtsAdapter()
      : new SystemTtsAdapter({ service, apiKey: this.decryptApiKey(service) });
  }

  private decryptApiKey(provider: KeyOwner): string | undefined {
    const stored = this.secrets[provider];
    if (!stored) return undefined;
    try {
      const buf = Buffer.from(stored, "base64");
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(buf);
      }
      return buf.toString("utf8");
    } catch {
      return undefined;
    }
  }

  private getStorePath(): string {
    return path.join(app.getPath("userData"), "saydone-settings.json");
  }

  private loadPersistedState(): void {
    try {
      const storePath = this.getStorePath();
      if (!fs.existsSync(storePath)) return;
      const raw = JSON.parse(fs.readFileSync(storePath, "utf8")) as {
        settings?: Partial<AppSettings>;
        secrets?: StoredSecrets;
      };
      if (raw.secrets) this.secrets = raw.secrets;
      if (raw.settings) {
        this.settings = {
          ...DEFAULT_SETTINGS,
          ...raw.settings,
          provider: {
            ...DEFAULT_SETTINGS.provider,
            ...(raw.settings.provider ?? {}),
            hasStoredKey: Boolean(
              this.secrets[raw.settings.provider?.provider ?? DEFAULT_SETTINGS.provider.provider],
            ),
          },
          guardrails: {
            ...DEFAULT_GUARDRAILS,
            ...(raw.settings.guardrails ?? {}),
          },
        };
      }
    } catch {
      // Fall back cleanly to default settings
    }
  }

  private savePersistedState(): void {
    try {
      const storePath = this.getStorePath();
      fs.mkdirSync(path.dirname(storePath), { recursive: true });
      fs.writeFileSync(
        storePath,
        JSON.stringify({ settings: this.settings, secrets: this.secrets }, null, 2),
        "utf8",
      );
    } catch {
      // Ignore write errors in restricted sandboxes
    }
  }
}

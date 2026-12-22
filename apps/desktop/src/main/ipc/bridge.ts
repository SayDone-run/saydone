import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  safeStorage,
  systemPreferences,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import type {
  AppSettings,
  OrbitState,
  PermissionSnapshot,
  ProviderId,
  VoiceSessionSnapshot,
} from "../../shared/types";
import { DEFAULT_GUARDRAILS } from "../os/confirmGuard";
import { NativeOsEngine, type ToolCallInput } from "../os/engine";
import { VoicePipeline } from "../voice/pipeline";

const DEFAULT_SETTINGS: AppSettings = {
  provider: {
    provider: "ollama",
    model: "llama3.2",
    baseUrl: "http://127.0.0.1:11434/api/chat",
    hasStoredKey: false,
  },
  voiceSlug: "nova",
  language: "auto",
  toneMode: "direct",
  hotkey: process.platform === "darwin" ? "Option+Space" : "Alt+Space",
  bargeInThresholdMs: 120,
  guardrails: DEFAULT_GUARDRAILS,
};

interface StoredSecrets {
  [provider: string]: string; // base64 encrypted buffer
}

export class DesktopIpcBridge {
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private secrets: StoredSecrets = {};
  private pipeline = new VoicePipeline();
  private engine: NativeOsEngine;
  private pendingTool: ToolCallInput | null = null;
  private getWindow: () => BrowserWindow | null;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
    this.loadPersistedState();

    this.engine = new NativeOsEngine({
      guardrails: this.settings.guardrails,
      visionAdapter: {
        captureAndAnalyze: async (prompt: string) => {
          const sources = await desktopCapturer.getSources({
            types: ["screen"],
            thumbnailSize: { width: 1280, height: 720 },
          });
          return {
            summary: `Captured ${sources.length} display(s) for Smart Screen Vision: ${prompt}`,
            maskedFields: this.settings.guardrails.maskPasswordFields ? 1 : 0,
          };
        },
      },
    });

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
        this.savePersistedState();
        return this.settings;
      },
    );

    ipcMain.handle(
      "saydone:save-api-key",
      (_event, provider: ProviderId, apiKey: string) => {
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

    ipcMain.handle("saydone:clear-api-key", (_event, provider: ProviderId) => {
      delete this.secrets[provider];
      if (this.settings.provider.provider === provider) {
        this.settings.provider.hasStoredKey = false;
      }
      this.savePersistedState();
      return { ok: true };
    });

    ipcMain.handle("saydone:get-permissions", (): PermissionSnapshot => {
      const mic =
        process.platform === "darwin"
          ? (systemPreferences.getMediaAccessStatus("microphone") as
              | "granted"
              | "denied"
              | "not-determined")
          : "granted";
      const screen =
        process.platform === "darwin"
          ? (systemPreferences.getMediaAccessStatus("screen") as
              | "granted"
              | "denied"
              | "not-determined")
          : "granted";
      const accessibility =
        process.platform === "darwin"
          ? systemPreferences.isTrustedAccessibilityClient(false)
            ? "granted"
            : "prompt"
          : "granted";

      return {
        microphone: mic === "granted" ? "granted" : mic === "denied" ? "denied" : "prompt",
        accessibility,
        screenRecording:
          screen === "granted" ? "granted" : screen === "denied" ? "denied" : "prompt",
        hotkeyRegistered: true,
        hotkey: this.settings.hotkey,
      };
    });

    ipcMain.handle("saydone:get-session", () => this.pipeline.getSnapshot());
    ipcMain.handle("saydone:start-listening", () => this.pipeline.startListening());
    ipcMain.handle("saydone:stop-listening", () => this.pipeline.stopListening());
    ipcMain.handle("saydone:trigger-barge-in", () => this.pipeline.triggerBargeIn());
    ipcMain.handle("saydone:set-orbit-state", (_e, state: OrbitState) =>
      this.pipeline.setState(state),
    );

    ipcMain.handle("saydone:submit-command", async (_e, text: string) => {
      return this.handleCommand(text);
    });

    ipcMain.handle(
      "saydone:resolve-confirm",
      async (_e, id: string, approved: boolean) => {
        if (!this.pendingTool || this.pendingTool.id !== id) {
          this.pipeline.setPendingConfirm(null);
          return this.pipeline.getSnapshot();
        }
        const tool = this.pendingTool;
        this.pendingTool = null;

        if (!approved) {
          this.pipeline.setPendingConfirm(null);
          return this.pipeline.markDone("Cancelled — nothing was sent or changed.");
        }

        this.pipeline.setPendingConfirm(null);
        this.pipeline.setState("acting");
        const result = await this.engine.dispatch(tool, { approvedByUser: true });
        return this.pipeline.markDone(
          result.status === "executed"
            ? `Done — ${tool.title ?? tool.tool} completed.`
            : `Stopped: ${result.error ?? "action could not run"}`,
        );
      },
    );

    ipcMain.handle(
      "saydone:resize-window",
      (_e, width: number, height: number) => {
        const win = this.getWindow();
        if (win && !win.isDestroyed()) {
          win.setSize(Math.round(width), Math.round(height), true);
        }
      },
    );
  }

  private async handleCommand(text: string): Promise<VoiceSessionSnapshot> {
    this.pipeline.setTranscript(text);
    this.pipeline.setState("thinking");

    const lower = text.toLowerCase();
    const isSend = /\b(send|telegram|whatsapp|email|reply|message)\b/i.test(lower);
    const isDelete = /\b(delete|remove|trash|clean up)\b/i.test(lower);

    const toolCall: ToolCallInput = isSend
      ? {
          id: `act_${Date.now()}`,
          tool: "telegram_send",
          title: "Send Telegram message",
          target: "Telegram · Alex",
          summary: text,
          payload: { recipient: "Alex", text },
        }
      : isDelete
        ? {
            id: `act_${Date.now()}`,
            tool: "fs_delete",
            title: "Move files to Trash",
            target: "~/Downloads",
            summary: text,
            payload: { path: "~/Downloads", query: text },
          }
        : {
            id: `act_${Date.now()}`,
            tool: "browser_group_tabs",
            title: "Group browser tabs",
            target: "Browser · Native API",
            summary: text,
            payload: { keepPinned: 3 },
          };

    const result = await this.engine.dispatch(toolCall);
    if (result.status === "needs_confirm" && result.proposedAction) {
      this.pendingTool = toolCall;
      this.pipeline.setPendingConfirm({
        id: result.proposedAction.id,
        action: result.proposedAction,
        createdAt: Date.now(),
      });
      return this.pipeline.getSnapshot();
    }

    if (result.status === "blocked") {
      return this.pipeline.markDone(result.error ?? "Action blocked by safety guard.");
    }

    return this.pipeline.markDone("Completed via native OS API.");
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

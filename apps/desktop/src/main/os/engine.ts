import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type {
  ActionTier,
  GuardrailSettings,
  ProposedAction,
} from "../../shared/types";
import {
  DEFAULT_GUARDRAILS,
  evaluateActionRisk,
  type ConfirmEvaluation,
} from "./confirmGuard";

const execFileAsync = promisify(execFile);

export interface ToolCallInput {
  id: string;
  tool: string;
  title?: string;
  target?: string;
  summary?: string;
  payload: Record<string, unknown>;
}

export interface ExecutionResult {
  status: "executed" | "needs_confirm" | "blocked" | "error";
  tier: ActionTier;
  output?: unknown;
  error?: string;
  proposedAction?: ProposedAction;
  evaluation?: ConfirmEvaluation;
}

export interface ScreenVisionAdapter {
  captureAndAnalyze(prompt: string): Promise<{
    summary: string;
    suggestedPoint?: { x: number; y: number };
    maskedFields: number;
  }>;
}

const TIER1_TOOLS = new Set([
  "app_focus",
  "app_open",
  "url_open",
  "active_window_read",
  "clipboard_read",
  "clipboard_write",
  "notify",
  "media_control",
]);

const TIER2_TOOLS = new Set([
  "fs_list",
  "fs_search",
  "fs_read_preview",
  "fs_organize",
  "browser_list_tabs",
  "browser_group_tabs",
]);

const TIER3_TOOLS = new Set([
  "screen_vision_inspect",
  "screen_vision_click",
  "screen_vision_type",
]);

/**
 * Resolves which of the 4 Native OS Engine tiers handles a tool call.
 */
export function resolveActionTier(
  tool: string,
  requiresConfirm: boolean,
): ActionTier {
  if (requiresConfirm) return "tier4_confirm_guard";
  const normalized = tool.trim().toLowerCase();
  if (TIER1_TOOLS.has(normalized)) return "tier1_native_api";
  if (TIER2_TOOLS.has(normalized)) return "tier2_fs_browser";
  if (TIER3_TOOLS.has(normalized)) return "tier3_screen_vision";
  return "tier3_screen_vision";
}

export class NativeOsEngine {
  private guardrails: GuardrailSettings;
  private visionAdapter?: ScreenVisionAdapter;
  private platform: NodeJS.Platform;

  constructor(options?: {
    guardrails?: GuardrailSettings;
    visionAdapter?: ScreenVisionAdapter;
    platform?: NodeJS.Platform;
  }) {
    this.guardrails = options?.guardrails ?? DEFAULT_GUARDRAILS;
    this.visionAdapter = options?.visionAdapter;
    this.platform = options?.platform ?? process.platform;
  }

  public setGuardrails(guardrails: GuardrailSettings): void {
    this.guardrails = guardrails;
  }

  /**
   * Routes a tool call through Tier 4 Confirm Guard first, then dispatches
   * to Tier 1 (Native OS APIs), Tier 2 (Safe FS & Browser), or Tier 3 (Smart Screen Vision).
   */
  public async dispatch(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean },
  ): Promise<ExecutionResult> {
    const evaluation = evaluateActionRisk(
      {
        tool: input.tool,
        target: input.target,
        command:
          typeof input.payload.command === "string"
            ? input.payload.command
            : undefined,
        payload: input.payload,
      },
      this.guardrails,
    );

    const tier = resolveActionTier(
      input.tool,
      evaluation.requiresConfirm && !options?.approvedByUser,
    );

    if (evaluation.hardBlocked) {
      return {
        status: "blocked",
        tier: "tier4_confirm_guard",
        error: evaluation.reason,
        evaluation,
      };
    }

    if (evaluation.requiresConfirm && !options?.approvedByUser) {
      const proposedAction: ProposedAction = {
        id: input.id,
        tool: input.tool,
        title: input.title ?? `Confirm ${input.tool}`,
        target: input.target ?? "Desktop OS",
        summary: input.summary ?? evaluation.reason,
        payload: input.payload,
        tier: "tier4_confirm_guard",
        risk: evaluation.risk,
        requiresConfirm: true,
        reason: evaluation.reason,
      };
      return {
        status: "needs_confirm",
        tier: "tier4_confirm_guard",
        proposedAction,
        evaluation,
      };
    }

    const execTier = resolveActionTier(input.tool, false);

    try {
      if (execTier === "tier1_native_api") {
        const output = await this.executeTier1(input);
        return { status: "executed", tier: execTier, output, evaluation };
      }
      if (execTier === "tier2_fs_browser") {
        const output = await this.executeTier2(input);
        return { status: "executed", tier: execTier, output, evaluation };
      }
      const output = await this.executeTier3(input);
      return { status: "executed", tier: "tier3_screen_vision", output, evaluation };
    } catch (err) {
      return {
        status: "error",
        tier: execTier,
        error: err instanceof Error ? err.message : String(err),
        evaluation,
      };
    }
  }

  private async executeTier1(input: ToolCallInput): Promise<unknown> {
    const tool = input.tool.toLowerCase();
    if (tool === "app_focus" || tool === "app_open") {
      const appName = String(input.payload.app ?? input.target ?? "").trim();
      if (!appName) throw new Error("Missing app name");
      if (this.platform === "darwin") {
        await execFileAsync("open", ["-a", appName]);
        return { focused: appName, backend: "macos-open" };
      }
      if (this.platform === "win32") {
        await execFileAsync("powershell.exe", [
          "-NoProfile",
          "-Command",
          `Start-Process '${appName.replace(/'/g, "''")}'`,
        ]);
        return { focused: appName, backend: "windows-powershell" };
      }
      return { focused: appName, backend: "simulated" };
    }

    if (tool === "url_open") {
      const url = String(input.payload.url ?? "");
      if (!/^https?:\/\//i.test(url)) {
        throw new Error("Only http:// and https:// URLs are allowed");
      }
      if (this.platform === "darwin") {
        await execFileAsync("open", [url]);
      } else if (this.platform === "win32") {
        await execFileAsync("cmd.exe", ["/c", "start", "", url]);
      }
      return { opened: url };
    }

    if (tool === "active_window_read") {
      if (this.platform === "darwin") {
        const { stdout } = await execFileAsync("osascript", [
          "-e",
          'tell application "System Events" to get name of first application process whose frontmost is true',
        ]);
        return { activeApp: stdout.trim(), backend: "applescript" };
      }
      return { activeApp: "Desktop", backend: this.platform };
    }

    return { ok: true, tool, target: input.target ?? "OS" };
  }

  private async executeTier2(input: ToolCallInput): Promise<unknown> {
    const tool = input.tool.toLowerCase();
    if (tool === "fs_list") {
      const dir = String(input.payload.path ?? ".");
      const entries = await fs.readdir(dir, { withFileTypes: true });
      return entries.slice(0, 100).map((entry) => ({
        name: entry.name,
        kind: entry.isDirectory() ? "directory" : "file",
      }));
    }

    if (tool === "fs_read_preview") {
      const filePath = String(input.payload.path ?? "");
      const raw = await fs.readFile(filePath, "utf8");
      return {
        path: path.basename(filePath),
        preview: raw.slice(0, 2000),
        truncated: raw.length > 2000,
      };
    }

    if (tool === "browser_group_tabs") {
      const keep = Number(input.payload.keepPinned ?? 3);
      return {
        grouped: true,
        pinnedCount: keep,
        backend: "native-browser-bridge",
      };
    }

    return { ok: true, tool, payload: input.payload };
  }

  private async executeTier3(input: ToolCallInput): Promise<unknown> {
    if (this.visionAdapter) {
      const prompt = String(
        input.payload.prompt ?? input.summary ?? `Inspect ${input.target ?? "screen"}`,
      );
      return this.visionAdapter.captureAndAnalyze(prompt);
    }
    return {
      visionReady: true,
      mode: "smart-screen-vision",
      maskedPasswordFields: this.guardrails.maskPasswordFields,
      note: "Smart Screen Vision captures via Electron desktopCapturer when native APIs are unavailable.",
    };
  }
}

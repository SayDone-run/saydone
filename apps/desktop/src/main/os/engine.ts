import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type {
  ActionTier,
  GuardrailSettings,
  ProposedAction,
} from "../../shared/types";
import { CdpBrowserEngine } from "../browser/cdpEngine";
import { DryRunController, isReadOnlyTool } from "../control/dryRun";
import {
  DEFAULT_GUARDRAILS,
  evaluateActionRisk,
  evaluateBrowserTargetRisk,
  validateSafeFsPath,
  type ConfirmEvaluation,
} from "./confirmGuard";

const execFileAsync = promisify(execFile);

export type CommandRunner = (
  file: string,
  args: string[],
  input?: string,
) => Promise<{ stdout: string; stderr: string }>;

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

export interface ScreenVisionAnalyzeOptions {
  mode?: "inspect" | "locate";
  target?: string;
  expectedWindow?: string;
  signal?: AbortSignal;
}

export interface ScreenVisionAdapter {
  captureAndAnalyze(
    prompt: string,
    options?: ScreenVisionAnalyzeOptions,
  ): Promise<{
    summary: string;
    description?: string;
    suggestedPoint?: { x: number; y: number };
    suggestedPhysicalPoint?: { x: number; y: number };
    suggestedBox?: { x: number; y: number; width: number; height: number };
    targetFound?: boolean;
    targetLabel?: string;
    maskedFields: number;
    scope?: "window" | "display";
    imageSize?: { width: number; height: number };
    captureBounds?: { x: number; y: number; width: number; height: number };
    scaleFactor?: number;
    activeWindow?: { appName: string; windowTitle: string; wmClass?: string };
    elements?: Array<{
      label: string;
      role?: string;
      point?: { x: number; y: number };
      physicalPoint?: { x: number; y: number };
    }>;
    model?: string;
    provider?: string;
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
  "browser_navigate",
  "browser_snapshot",
  "browser_click",
  "browser_type",
  "browser_scroll",
  "browser_read_page",
]);

const TIER3_TOOLS = new Set([
  "screen_vision_inspect",
  "screen_vision_click",
  "screen_vision_type",
]);

const ORGANIZE_CATEGORIES: Record<string, string[]> = {
  Documents: [".pdf", ".doc", ".docx", ".txt", ".md", ".rtf", ".xls", ".xlsx", ".csv", ".ppt", ".pptx"],
  Images: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".heic"],
  Audio: [".mp3", ".wav", ".m4a", ".flac", ".ogg"],
  Video: [".mp4", ".mov", ".mkv", ".webm"],
  Archives: [".zip", ".tar", ".gz", ".7z", ".rar", ".dmg", ".deb", ".AppImage"],
  Code: [".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".rs", ".json", ".yml", ".yaml", ".sh"],
};

function defaultExecCommand(
  file: string,
  args: string[],
  input?: string,
): Promise<{ stdout: string; stderr: string }> {
  if (input === undefined) {
    return execFileAsync(file, args, { timeout: 10000 }).then((r) => ({
      stdout: String(r.stdout ?? ""),
      stderr: String(r.stderr ?? ""),
    }));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr || `${file} exited with code ${code}`));
    });
    child.stdin.write(input);
    child.stdin.end();
  });
}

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
  private browserEngine?: CdpBrowserEngine;
  private platform: NodeJS.Platform;
  private runCmd: CommandRunner;
  private isAbortedCheck?: () => boolean;
  private dryRunController?: DryRunController;

  constructor(options?: {
    guardrails?: GuardrailSettings;
    visionAdapter?: ScreenVisionAdapter;
    browserEngine?: CdpBrowserEngine;
    dryRunController?: DryRunController;
    platform?: NodeJS.Platform;
    execCommand?: CommandRunner;
  }) {
    this.guardrails = options?.guardrails ?? DEFAULT_GUARDRAILS;
    this.visionAdapter = options?.visionAdapter;
    this.browserEngine = options?.browserEngine;
    this.dryRunController = options?.dryRunController;
    this.platform = options?.platform ?? process.platform;
    this.runCmd = options?.execCommand ?? defaultExecCommand;
  }

  public setGuardrails(guardrails: GuardrailSettings): void {
    this.guardrails = guardrails;
  }

  public setAbortCheck(fn: () => boolean): void {
    this.isAbortedCheck = fn;
  }

  /**
   * Routes a tool call through Tier 4 Confirm Guard first, then dispatches
   * to Tier 1 (Native OS APIs on macOS, Windows, Linux), Tier 2 (Safe FS & Browser),
   * or Tier 3 (Smart Screen Vision).
   */
  public async dispatch(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<ExecutionResult> {
    if (options?.isAborted?.() || this.isAbortedCheck?.() || options?.signal?.aborted) {
      return {
        status: "blocked",
        tier: "tier4_confirm_guard",
        error: "Stopped by emergency stop.",
      };
    }
    if (this.dryRunController?.isEnabled() && !isReadOnlyTool(input.tool)) {
      return this.dryRunController.simulateTool(input, {
        browserEngine: this.browserEngine,
      });
    }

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

    if (
      input.tool.trim().toLowerCase() === "browser_click" &&
      this.browserEngine
    ) {
      const rawTarget =
        typeof input.payload.target === "number" || typeof input.payload.target === "string"
          ? input.payload.target
          : String(input.payload.selector ?? input.payload.id ?? "");
      if (rawTarget !== "") {
        const meta = await this.browserEngine.inspectTarget(rawTarget);
        const targetEval = evaluateBrowserTargetRisk(meta, this.guardrails);
        if (targetEval?.hardBlocked) {
          return {
            status: "blocked",
            tier: "tier4_confirm_guard",
            error: targetEval.reason,
            evaluation: targetEval,
          };
        }
        if (targetEval?.requiresConfirm && !options?.approvedByUser) {
          const proposedAction: ProposedAction = {
            id: input.id,
            tool: input.tool,
            title: input.title ?? `Confirm click "${meta.label || String(rawTarget)}"`,
            target: meta.label || String(rawTarget),
            summary: targetEval.reason,
            payload: input.payload,
            tier: "tier4_confirm_guard",
            risk: targetEval.risk,
            requiresConfirm: true,
            reason: targetEval.reason,
          };
          return {
            status: "needs_confirm",
            tier: "tier4_confirm_guard",
            proposedAction,
            evaluation: targetEval,
          };
        }
      }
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
      const output = await this.executeTier3(input, options);
      if (output && typeof output === "object" && "__needsConfirm" in output) {
        const confirmObj = output as {
          __needsConfirm: true;
          proposedAction: ProposedAction;
          evaluation: ConfirmEvaluation;
        };
        return {
          status: "needs_confirm",
          tier: "tier4_confirm_guard",
          proposedAction: confirmObj.proposedAction,
          evaluation: confirmObj.evaluation,
        };
      }
      return { status: "executed", tier: "tier3_screen_vision", output, evaluation };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/^Blocked\b/i.test(msg)) {
        return {
          status: "blocked",
          tier: "tier4_confirm_guard",
          error: msg,
          evaluation,
        };
      }
      return {
        status: "error",
        tier: execTier,
        error: msg,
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
        await this.runCmd("open", ["-a", appName]);
        return { focused: appName, backend: "macos-open" };
      }
      if (this.platform === "win32") {
        const safe = appName.replace(/'/g, "''");
        await this.runCmd("powershell.exe", [
          "-NoProfile",
          "-Command",
          `$p = Get-Process -Name '${safe}' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { (New-Object -ComObject WScript.Shell).AppActivate($p.Id) } else { Start-Process '${safe}' }`,
        ]);
        return { focused: appName, backend: "windows-powershell" };
      }
      // Linux: try wmctrl to focus an existing window, fall back to xdotool or gtk-launch/nohup
      try {
        await this.runCmd("wmctrl", ["-a", appName]);
        return { focused: appName, backend: "linux-wmctrl" };
      } catch {
        try {
          await this.runCmd("xdotool", ["search", "--name", appName, "windowactivate"]);
          return { focused: appName, backend: "linux-xdotool" };
        } catch {
          await this.runCmd("xdg-open", [appName]);
          return { focused: appName, backend: "linux-xdg-open" };
        }
      }
    }

    if (tool === "url_open") {
      const url = String(input.payload.url ?? "");
      if (!/^https?:\/\//i.test(url)) {
        throw new Error("Only http:// and https:// URLs are allowed");
      }
      if (this.platform === "darwin") {
        await this.runCmd("open", [url]);
        return { opened: url, backend: "macos-open" };
      }
      if (this.platform === "win32") {
        await this.runCmd("powershell.exe", ["-NoProfile", "-Command", `Start-Process '${url.replace(/'/g, "''")}'`]);
        return { opened: url, backend: "windows-powershell" };
      }
      await this.runCmd("xdg-open", [url]);
      return { opened: url, backend: "linux-xdg-open" };
    }

    if (tool === "active_window_read") {
      if (this.platform === "darwin") {
        const { stdout } = await this.runCmd("osascript", [
          "-e",
          'tell application "System Events" to get name of first application process whose frontmost is true',
        ]);
        return { activeApp: stdout.trim(), backend: "macos-applescript" };
      }
      if (this.platform === "win32") {
        const { stdout } = await this.runCmd("powershell.exe", [
          "-NoProfile",
          "-Command",
          "Add-Type -MemberDefinition '[DllImport(\"user32.dll\")]public static extern IntPtr GetForegroundWindow();[DllImport(\"user32.dll\")]public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int c);' -Name W -Namespace N; $sb = New-Object System.Text.StringBuilder 256; [void][N.W]::GetWindowText([N.W]::GetForegroundWindow(), $sb, 256); $sb.ToString()",
        ]);
        return { activeApp: stdout.trim(), backend: "windows-win32" };
      }
      const { stdout } = await this.runCmd("xdotool", ["getactivewindow", "getwindowname"]);
      return { activeApp: stdout.trim(), backend: "linux-xdotool" };
    }

    if (tool === "clipboard_read") {
      if (this.platform === "darwin") {
        const { stdout } = await this.runCmd("pbpaste", []);
        return { text: stdout, backend: "macos-pbpaste" };
      }
      if (this.platform === "win32") {
        const { stdout } = await this.runCmd("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard"]);
        return { text: stdout, backend: "windows-powershell" };
      }
      try {
        const { stdout } = await this.runCmd("wl-paste", []);
        return { text: stdout, backend: "linux-wl-paste" };
      } catch {
        const { stdout } = await this.runCmd("xclip", ["-o", "-selection", "clipboard"]);
        return { text: stdout, backend: "linux-xclip" };
      }
    }

    if (tool === "clipboard_write") {
      const text = String(input.payload.text ?? "");
      if (this.platform === "darwin") {
        await this.runCmd("pbcopy", [], text);
        return { copied: true, bytes: text.length, backend: "macos-pbcopy" };
      }
      if (this.platform === "win32") {
        await this.runCmd("powershell.exe", [
          "-NoProfile",
          "-Command",
          `Set-Clipboard -Value '${text.replace(/'/g, "''")}'`,
        ]);
        return { copied: true, bytes: text.length, backend: "windows-powershell" };
      }
      try {
        await this.runCmd("wl-copy", [], text);
        return { copied: true, bytes: text.length, backend: "linux-wl-copy" };
      } catch {
        await this.runCmd("xclip", ["-selection", "clipboard"], text);
        return { copied: true, bytes: text.length, backend: "linux-xclip" };
      }
    }

    if (tool === "notify") {
      const title = String(input.payload.title ?? "SayDone");
      const body = String(input.payload.body ?? input.summary ?? "");
      if (this.platform === "darwin") {
        const escTitle = title.replace(/"/g, '\\"');
        const escBody = body.replace(/"/g, '\\"');
        await this.runCmd("osascript", ["-e", `display notification "${escBody}" with title "${escTitle}"`]);
        return { notified: true, backend: "macos-osascript" };
      }
      if (this.platform === "win32") {
        await this.runCmd("powershell.exe", [
          "-NoProfile",
          "-Command",
          `[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; Write-Output '${title.replace(/'/g, "''")}'`,
        ]);
        return { notified: true, backend: "windows-toast" };
      }
      await this.runCmd("notify-send", [title, body]);
      return { notified: true, backend: "linux-notify-send" };
    }

    throw new Error(`Unsupported Tier 1 tool: ${tool}`);
  }

  private async executeTier2(input: ToolCallInput): Promise<unknown> {
    const tool = input.tool.toLowerCase();

    if (tool === "fs_list") {
      const check = validateSafeFsPath(String(input.payload.path ?? "."), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      const entries = await fs.readdir(check.resolved, { withFileTypes: true });
      return {
        path: check.resolved,
        entries: entries.slice(0, 100).map((entry) => ({
          name: entry.name,
          kind: entry.isDirectory() ? "directory" : "file",
        })),
      };
    }

    if (tool === "fs_read_preview") {
      const check = validateSafeFsPath(String(input.payload.path ?? ""), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      const raw = await fs.readFile(check.resolved, "utf8");
      return {
        path: check.resolved,
        name: path.basename(check.resolved),
        preview: raw.slice(0, 4000),
        truncated: raw.length > 4000,
      };
    }

    if (tool === "fs_search") {
      const check = validateSafeFsPath(String(input.payload.path ?? "."), { allowHomeRoot: true });
      if (!check.ok) throw new Error(check.reason);
      const query = String(input.payload.query ?? "").trim().toLowerCase();
      if (!query) throw new Error("Missing search query");
      const maxResults = Math.min(50, Number(input.payload.limit ?? 25));
      const matches: string[] = [];

      const walk = async (dir: string, depth: number): Promise<void> => {
        if (depth > 4 || matches.length >= maxResults) return;
        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          if (matches.length >= maxResults) break;
          if (entry.name === "node_modules" || entry.name === ".git") continue;
          const full = path.join(dir, entry.name);
          if (entry.name.toLowerCase().includes(query)) {
            matches.push(full);
          }
          if (entry.isDirectory()) {
            await walk(full, depth + 1);
          }
        }
      };

      await walk(check.resolved, 0);
      return { root: check.resolved, query, matches };
    }

    if (tool === "fs_organize") {
      const check = validateSafeFsPath(String(input.payload.path ?? ""), { allowHomeRoot: false });
      if (!check.ok) throw new Error(check.reason);
      const dryRun = Boolean(input.payload.dryRun);
      const entries = await fs.readdir(check.resolved, { withFileTypes: true });
      const moved: Array<{ file: string; category: string }> = [];

      for (const entry of entries) {
        if (!entry.isFile() || entry.name.startsWith(".")) continue;
        const ext = path.extname(entry.name).toLowerCase();
        const category =
          Object.entries(ORGANIZE_CATEGORIES).find(([, exts]) =>
            exts.includes(ext),
          )?.[0] ?? "Other";
        const destDir = path.join(check.resolved, category);
        const destPath = path.join(destDir, entry.name);

        if (!dryRun) {
          await fs.mkdir(destDir, { recursive: true });
          await fs.rename(path.join(check.resolved, entry.name), destPath);
        }
        moved.push({ file: entry.name, category });
      }

      return { path: check.resolved, dryRun, movedCount: moved.length, moved };
    }

    if (tool.startsWith("browser_") && tool !== "browser_group_tabs" && tool !== "browser_list_tabs") {
      const browser = (this.browserEngine ??= new CdpBrowserEngine());
      if (tool === "browser_navigate") {
        return browser.navigate(String(input.payload.url ?? ""));
      }
      if (tool === "browser_snapshot") {
        return browser.snapshot();
      }
      if (tool === "browser_click") {
        const target =
          typeof input.payload.target === "number" || typeof input.payload.target === "string"
            ? input.payload.target
            : String(input.payload.selector ?? input.payload.id ?? "");
        return browser.click(target);
      }
      if (tool === "browser_type") {
        const target =
          typeof input.payload.target === "number" || typeof input.payload.target === "string"
            ? input.payload.target
            : String(input.payload.selector ?? input.payload.id ?? "");
        return browser.type(
          target,
          String(input.payload.text ?? ""),
          Boolean(input.payload.pressEnter),
        );
      }
      if (tool === "browser_scroll") {
        const dir = String(input.payload.direction ?? "down") as
          | "down"
          | "up"
          | "left"
          | "right"
          | "top"
          | "bottom";
        const amt =
          typeof input.payload.amount === "number" ? input.payload.amount : undefined;
        return browser.scroll(dir, amt);
      }
      if (tool === "browser_read_page") {
        return browser.readPage();
      }
    }

    if (tool === "browser_group_tabs" || tool === "browser_list_tabs") {
      const keep = Number(input.payload.keepPinned ?? 3);
      return {
        tool,
        grouped: tool === "browser_group_tabs",
        pinnedCount: keep,
        platform: this.platform,
        backend: "native-browser-bridge",
      };
    }

    throw new Error(`Unsupported Tier 2 tool: ${tool}`);
  }

  private async executeTier3(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; signal?: AbortSignal },
  ): Promise<unknown> {
    if (!this.visionAdapter) {
      throw new Error("Smart Screen Vision adapter is not initialized.");
    }
    const tool = input.tool.trim().toLowerCase();
    const expectedWindow =
      typeof input.payload.expectedWindow === "string"
        ? input.payload.expectedWindow
        : typeof input.payload.app === "string"
          ? input.payload.app
          : undefined;

    if (tool === "screen_vision_click" || tool === "screen_vision_type") {
      const target = String(
        input.payload.target ?? input.payload.prompt ?? input.target ?? "",
      ).trim();
      if (!target) {
        throw new Error(`Missing target description for ${tool}`);
      }
      const analysis = await this.visionAdapter.captureAndAnalyze(target, {
        mode: "locate",
        target,
        expectedWindow,
        signal: options?.signal,
      });
      if (analysis.targetFound === false || !analysis.suggestedPoint) {
        throw new Error(
          `Target "${target}" was not found on the captured screen (${analysis.summary}).`,
        );
      }

      const labelForRisk = analysis.targetLabel || target;
      const targetEval = evaluateBrowserTargetRisk(
        {
          label: labelForRisk,
          isPassword: /\b(password|passcode|pin|cvv|cvc|otp|2fa)\b/i.test(labelForRisk),
        },
        this.guardrails,
      );
      if (targetEval?.hardBlocked) {
        throw new Error(targetEval.reason);
      }
      if (targetEval?.requiresConfirm && !options?.approvedByUser) {
        return {
          __needsConfirm: true as const,
          proposedAction: {
            id: input.id,
            tool: input.tool,
            title: input.title ?? `Confirm ${tool} "${labelForRisk}"`,
            target: labelForRisk,
            summary: targetEval.reason,
            payload: input.payload,
            tier: "tier4_confirm_guard" as const,
            risk: targetEval.risk,
            requiresConfirm: true,
            reason: targetEval.reason,
          },
          evaluation: targetEval,
        };
      }

      return {
        ...analysis,
        tool,
        target: labelForRisk,
        ...(tool === "screen_vision_type"
          ? { textLength: String(input.payload.text ?? "").length }
          : {}),
      };
    }

    const prompt = String(
      input.payload.prompt ?? input.summary ?? `Inspect ${input.target ?? "screen"}`,
    );
    return this.visionAdapter.captureAndAnalyze(prompt, {
      mode: "inspect",
      expectedWindow,
      signal: options?.signal,
    });
  }
}

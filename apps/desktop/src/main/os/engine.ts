import type { SavedFile } from "../browser/pageFiles";
import { humanCheckNote } from "../browser/humanCheck";
import { answerFileWindow } from "./fileDialog";
import { evaluateClickRisk, evaluateEnterRisk, hotkeyNeedsConfirm, isActionUrl, isTextField, textPressesKeys } from "./knownSafe";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import { readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type {
  ActionTier,
  BoundingBox,
  GuardrailSettings,
  ProposedAction,
  RiskLevel,
} from "../../shared/types";
import { CdpBrowserEngine, isPasswordFieldDescriptor } from "../browser/cdpEngine";
import type { PageFormFillEntry } from "../browser/pageForm";
import type { ProfileStore } from "../profile/profileStore";
import { DryRunController, isReadOnlyTool } from "../control/dryRun";
import { FILE_TOOLS, FileOpsEngine, inspectFileToolRisk } from "../files";
import { executePhotoTool, inspectPhotoToolRisk, PHOTO_TOOLS, type PhotoEngine } from "../photos";
import { FORMS_MATH_TOOL_NAMES, FormsMathEngine, inspectFormsMathToolRisk } from "../forms";
import {
  DEFAULT_GUARDRAILS,
  evaluateActionRisk,
  evaluateBrowserTargetRisk,
  validateSafeFsPath,
  type ConfirmEvaluation,
} from "./confirmGuard";
import { LinuxNativeUiAdapter } from "./linuxNativeUiAdapter";
import { MacOsNativeUiAdapter } from "./macosNativeUiAdapter";
import { WindowsNativeUiAdapter } from "./windowsNativeUiAdapter";
import {
  findMatchingNativeElements,
  UnsupportedNativeUiAdapter,
  type NativeElementTreeResult,
  type NativeUiAdapter,
  type NativeUiElement,
  type NativeWindowInfo,
} from "./nativeUiAdapter";
import { describeSeveral, isDisabled, isDone, isOutOfView, judge, pickElement, type ActionOutcome } from "./screenMap";
import { checkSensitiveSurface } from "./sensitiveSurface";
import { chatShows, openChat, sendToOpenChat, type MessengerHands } from "./messenger";
import { quoteAppleScript, quotePowerShell } from "./shellQuote";

const execFileAsync = promisify(execFile);

/** How much of a window is read when a control is looked for. */
const MAP_NODES = 800;
/** A window answers at once or a little later; after about two seconds SayDone stops waiting. */
const RESULT_PAUSES_MS = [120, 300, 600, 900];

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

/** Whom the person means by "mum" or "Andrey", and in which app. */
export interface PeopleBook {
  find(who: string, app?: string): { app: string; chat: string } | undefined;
  remember(who: string, app: string, chat: string): void;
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

/** They look or calculate and change nothing. */
const LOOKING_TOOLS = new Set([
  "native_inspect", "native_find_elements", "fs_search_content", "fs_read_document", "math_calculate", "form_inspect", "doc_ask_whole",
]);

const TIER1_TOOLS = new Set([
  "app_focus",
  "app_open",
  "url_open",
  "active_window_read",
  "clipboard_read",
  "clipboard_write",
  "notify",
  "media_control",
  "native_inspect",
  "native_find_elements",
  "native_click",
  "native_type",
  "native_scroll",
  "native_drag",
  "native_hotkey",
  "file_window",
]);

/** Trash, Recycle Bin and their Russian and Ukrainian names. */
const TRASH_LABEL = /(?<!\p{L})(?:trash|recycle bin|bin|wastebasket|корзин\p{L}*|кошик\p{L}*|смітник\p{L}*)(?!\p{L})/iu;

function centerOf(b: BoundingBox): { x: number; y: number } {
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}

function contains(b: BoundingBox, p: { x: number; y: number }): boolean {
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
}

const UNIMPLEMENTED_TOOLS = new Set([
  "telegram_send",
  "whatsapp_send",
  "email_send",
  "slack_send",
  "post_publish",
  "fs_delete",
  "fs_trash",
  "file_remove",
  "email_delete",
  "payment_checkout",
  "purchase_confirm",
  "transfer_funds",
  "browser_submit_form",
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
  "browser_form_read",
  "browser_form_fill",
  "browser_scroll",
  "browser_read_page",
  "browser_save_image",
  "browser_download",
  "browser_attach",
]);

/** Local file tools: whatever they write stays on this computer. */
const PROFILE_FILE_TOOLS = /^(fs_(create|edit|read|search)|doc_|form_|excel_)/;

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

/** Where the person's downloads go; on Linux the folder is named in their own language. */
function downloadsFolder(): string {
  if (process.platform === "linux") {
    try {
      const named = /^XDG_DOWNLOAD_DIR="(?:\$HOME\/)?([^"]+)"/m.exec(readFileSync(path.join(os.homedir(), ".config", "user-dirs.dirs"), "utf8"))?.[1];
      if (named) return path.resolve(os.homedir(), named);
    } catch {
      /* no such list */
    }
  }
  return path.join(os.homedir(), "Downloads");
}

/** A folder new files may go to. Places from which systems start programs by themselves are refused. */
function saveFolder(folder: string): string {
  const full = path.isAbsolute(folder) || folder.startsWith("~") ? folder : path.join(os.homedir(), folder);
  const check = validateSafeFsPath(full, { allowHomeRoot: true });
  if (!check.ok) throw new Error(`Blocked: ${check.reason ?? "this folder is protected."}`);
  if (path.relative(os.homedir(), check.resolved).split(/[\\/]/).some((part) => /^(?:\.[^.].*|startup|launchagents|library|appdata)$/i.test(part))) {
    throw new Error("Blocked: files are not saved into system or hidden folders.");
  }
  return check.resolved;
}

function defaultExecCommand(
  file: string,
  args: string[],
  input?: string,
): Promise<{ stdout: string; stderr: string }> {
  if (input === undefined) {
    // On plain Linux desktops xdg-open lives as long as the program it opened, so do not wait for it or stop it.
    if (file === "xdg-open") {
      return new Promise((resolve, reject) => {
        const child = spawn(file, args, { stdio: "ignore", detached: true });
        const done = setTimeout(() => {
          child.unref();
          resolve({ stdout: "", stderr: "" });
        }, 2500);
        child.once("error", (err) => {
          clearTimeout(done);
          reject(err);
        });
        child.once("exit", (code) => {
          clearTimeout(done);
          if (code === 0) resolve({ stdout: "", stderr: "" });
          else reject(new Error(`xdg-open could not open ${args[0] ?? "it"} (code ${code})`));
        });
      });
    }
    return execFileAsync(file, args, { timeout: 10000 }).then((r) => ({
      stdout: String(r.stdout ?? ""),
      stderr: String(r.stderr ?? ""),
    }));
  }
  return new Promise((resolve, reject) => {
    // These two stay in the background to serve the clipboard and would hold their output open for good.
    const stays = file === "xclip" || file === "wl-copy";
    const child = spawn(file, args, { stdio: ["pipe", stays ? "ignore" : "pipe", stays ? "ignore" : "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => (stdout += d.toString()));
    child.stderr?.on("data", (d) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr || `${file} exited with code ${code}`));
    });
    child.stdin!.on("error", () => {});
    child.stdin!.end(input);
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
  if (TIER2_TOOLS.has(normalized) || FILE_TOOLS.has(normalized) || PHOTO_TOOLS.has(normalized) || FORMS_MATH_TOOL_NAMES.has(normalized)) return "tier2_fs_browser";
  if (TIER3_TOOLS.has(normalized)) return "tier3_screen_vision";
  return "tier3_screen_vision";
}

export class NativeOsEngine {
  private guardrails: GuardrailSettings;
  private visionAdapter?: ScreenVisionAdapter;
  private browserEngine?: CdpBrowserEngine;
  private nativeUiAdapter: NativeUiAdapter;
  private lastOtherWindow: NativeWindowInfo | null = null;
  private people?: PeopleBook;
  /** True when an earlier try of the same thing was cut off and nobody knows how it ended. */
  private brokeOff?: (tool: string, target: string) => boolean;
  private askAlways = false;
  private platform: NodeJS.Platform;
  private runCmd: CommandRunner;
  private isAbortedCheck?: () => boolean;
  private dryRunController?: DryRunController;
  private profile?: ProfileStore;
  public readonly fileOps: FileOpsEngine;
  private photoEngine?: PhotoEngine;
  public readonly formsMath: FormsMathEngine;

  constructor(options?: {
    guardrails?: GuardrailSettings;
    visionAdapter?: ScreenVisionAdapter;
    browserEngine?: CdpBrowserEngine;
    dryRunController?: DryRunController;
    nativeUiAdapter?: NativeUiAdapter;
    platform?: NodeJS.Platform;
    execCommand?: CommandRunner;
    backupRoot?: string;
    photoEngine?: PhotoEngine;
    profile?: ProfileStore;
    people?: PeopleBook;
    brokeOff?: (tool: string, target: string) => boolean;
  }) {
    this.guardrails = options?.guardrails ?? DEFAULT_GUARDRAILS;
    this.visionAdapter = options?.visionAdapter;
    this.browserEngine = options?.browserEngine;
    this.dryRunController = options?.dryRunController;
    this.platform = options?.platform ?? process.platform;
    this.nativeUiAdapter =
      options?.nativeUiAdapter ??
      (this.platform === "linux"
        ? new LinuxNativeUiAdapter()
        : this.platform === "win32"
          ? new WindowsNativeUiAdapter()
          : this.platform === "darwin"
            ? new MacOsNativeUiAdapter()
            : new UnsupportedNativeUiAdapter(this.platform));
    this.runCmd = options?.execCommand ?? defaultExecCommand;
    this.photoEngine = options?.photoEngine;
    this.profile = options?.profile;
    this.people = options?.people;
    this.brokeOff = options?.brokeOff;
    this.fileOps = new FileOpsEngine({
      platform: this.platform,
      runCmd: this.runCmd,
      backupRoot: options?.backupRoot,
    });
    this.formsMath = new FormsMathEngine({ undoManager: this.fileOps.undoManager });
  }

  /** For tasks nobody is watching, such as those a letter starts: every step that is more than looking needs a yes. */
  public setAskAlways(on: boolean): void {
    this.askAlways = on;
  }

  public setPhotoEngine(photoEngine: PhotoEngine): void {
    this.photoEngine = photoEngine;
  }

  public setGuardrails(guardrails: GuardrailSettings): void {
    this.guardrails = guardrails;
  }

  public setAbortCheck(fn: () => boolean): void {
    this.isAbortedCheck = fn;
  }

  /**
   * Fills the person's saved details into a tool call, asks before a new site gets them,
   * and takes them out of the result again, so the AI never sees the values.
   */
  public async dispatch(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<ExecutionResult> {
    const profile = this.profile;
    if (!profile) return this.run(input, options);
    const { used, missing } = profile.inspect(input.payload);
    const refuse = (error: string): ExecutionResult => ({ status: "error", tier: "tier4_confirm_guard", error });
    if (missing.length) {
      return refuse(`Not saved in the profile: ${missing.join(", ")}. Nothing was done. Ask the user for it, or leave it out.`);
    }
    if (!used.length) {
      const res = await this.run(input, options);
      return res.output === undefined && !res.error ? res : { ...res, output: profile.hide(res.output), error: res.error && profile.hide(res.error) };
    }
    const tool = input.tool.trim().toLowerCase();
    const onPage = tool === "browser_form_fill" || tool === "browser_type";
    const inProgram = tool === "native_type";
    if (!onPage && !inProgram && !PROFILE_FILE_TOOLS.test(tool)) {
      return refuse("Saved details can only be used in documents, forms and text fields. Nothing was done.");
    }
    const dryRun = Boolean(this.dryRunController?.isEnabled());
    if ((onPage || inProgram) && !dryRun) {
      const bank = profile.documentOnly(used);
      if (bank.length) return refuse(`${bank.map((b) => b.label).join(", ")}: bank details are only put into documents. Leave them to the user.`);
      const page = onPage ? await this.browserEngine?.openPageUrl() : null;
      if (onPage && !page) return refuse("No ordinary web page is open. Open the page first.");
      const place = page ? new URL(page).host : "the open program";
      if (!page || !profile.isSiteAllowed(place)) {
        if (!options?.approvedByUser) {
          const reason = `Fill in your details on ${place}: ${used.map((u) => u.label.toLowerCase()).join(", ")}?`;
          return {
            status: "needs_confirm",
            tier: "tier4_confirm_guard",
            proposedAction: {
              id: input.id,
              tool: input.tool,
              title: "Fill in your details",
              target: place,
              summary: reason,
              payload: {
                ...Object.fromEntries(used.map((u) => [u.label, u.value])),
                ...(input.payload.pressEnter ? { "Then": "Presses Enter" } : {}),
              },
              tier: "tier4_confirm_guard",
              risk: "medium",
              requiresConfirm: true,
              reason,
            },
            evaluation: { requiresConfirm: true, hardBlocked: false, risk: "medium", category: "unknown", reason },
          };
        }
        if (page) profile.allowSite(place);
      }
    }
    const payload = profile.reveal(input.payload);
    const logo = tool === "fs_create_document" ? profile.logoFor(used) : null;
    const res = await this.run({ ...input, payload: logo ? { ...payload, logoPath: logo } : payload }, options);
    if (res.proposedAction?.payload && "logoPath" in res.proposedAction.payload) {
      const { logoPath: _own, ...shown } = res.proposedAction.payload;
      res.proposedAction = { ...res.proposedAction, payload: shown };
    }
    return { ...res, output: profile.hide(res.output, used), error: res.error && profile.hide(res.error, used) };
  }

  /**
   * Routes a tool call through Tier 4 Confirm Guard first, then dispatches
   * to Tier 1 (Native OS APIs on macOS, Windows, Linux), Tier 2 (Safe FS & Browser),
   * or Tier 3 (Smart Screen Vision).
   */
  private async run(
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
    if (input.tool.trim().toLowerCase() === "message_send") return this.sendMessage(input, options);
    if (/^(?:browser_download|browser_attach|file_window)$/.test(input.tool.trim().toLowerCase())) return this.moveFiles(input, options);
    const photoRisk = inspectPhotoToolRisk(input.tool, input.payload);
    if (photoRisk?.requireConfirm && !options?.approvedByUser) {
      const reason = photoRisk.reason ?? "Photo action requires confirmation.";
      const photoEval: ConfirmEvaluation = {
        requiresConfirm: true,
        hardBlocked: false,
        risk: "high",
        category: "delete",
        reason,
      };
      const proposedAction: ProposedAction = {
        id: input.id,
        tool: input.tool,
        title: input.title ?? reason,
        target: input.target ?? "Local Photos",
        summary: reason,
        payload: input.payload,
        tier: "tier4_confirm_guard",
        risk: "high",
        requiresConfirm: true,
        reason,
      };
      return {
        status: "needs_confirm",
        tier: "tier4_confirm_guard",
        proposedAction,
        evaluation: photoEval,
      };
    }
    const fileRisk =
      inspectFileToolRisk(input.tool, input.payload, this.guardrails) ??
      inspectFormsMathToolRisk(input.tool, input.payload, this.guardrails);
    if (fileRisk?.evaluation.hardBlocked) {
      return {
        status: "blocked",
        tier: "tier4_confirm_guard",
        error: fileRisk.evaluation.reason,
        evaluation: fileRisk.evaluation,
      };
    }
    if (fileRisk?.evaluation.requiresConfirm && !options?.approvedByUser) {
      const proposedAction: ProposedAction = {
        id: input.id,
        tool: input.tool,
        title: input.title ?? `Confirm ${input.tool}`,
        target: input.target ?? "Local Files",
        summary: fileRisk.evaluation.reason,
        payload: fileRisk.confirmDetails ? { ...input.payload, ...fileRisk.confirmDetails } : input.payload,
        tier: "tier4_confirm_guard",
        risk: fileRisk.evaluation.risk,
        requiresConfirm: true,
        reason: fileRisk.evaluation.reason,
      };
      return {
        status: "needs_confirm",
        tier: "tier4_confirm_guard",
        proposedAction,
        evaluation: fileRisk.evaluation,
      };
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

    const browserTool = input.tool.trim().toLowerCase();
    const address = String(input.payload.url ?? "").trim();
    const fullAddress = /^[a-z]+:/i.test(address) ? address : `https://${address}`;
    if (browserTool === "browser_navigate" && !options?.approvedByUser && isActionUrl(fullAddress)) {
      const reason = `Opening "${address}" may send, delete or pay, so it requires explicit human confirmation.`;
      return {
        status: "needs_confirm",
        tier: "tier4_confirm_guard",
        proposedAction: {
          id: input.id,
          tool: input.tool,
          title: input.title ?? `Confirm opening ${address}`,
          target: address,
          summary: reason,
          payload: input.payload,
          tier: "tier4_confirm_guard",
          risk: "high",
          requiresConfirm: true,
          reason,
        },
        evaluation: { requiresConfirm: true, hardBlocked: false, risk: "high", category: "unknown", reason },
      };
    }
    // Typing starts with a click on the target. A button, link or tick box would be pressed by it
    // with none of the questions a click gets, so text goes into text fields only.
    if (browserTool === "browser_type" && this.browserEngine) {
      const spot = input.payload.target ?? input.payload.selector ?? input.payload.id;
      if (typeof spot === "number" || (typeof spot === "string" && spot.trim() !== "")) {
        const field = await this.browserEngine.inspectTarget(spot).catch(() => null);
        if (field?.found && !field.isPassword && !isTextField(field)) {
          return {
            status: "blocked",
            tier: "tier4_confirm_guard",
            error: `"${field.label || String(spot)}" is not a text field. browser_type writes only into text fields; to press a button or a link use browser_click.`,
            evaluation,
          };
        }
      }
    }

    const pressesEnter = browserTool === "browser_type" && Boolean(input.payload.pressEnter);
    if ((browserTool === "browser_click" || pressesEnter) && this.browserEngine) {
      const rawTarget =
        typeof input.payload.target === "number" || typeof input.payload.target === "string"
          ? input.payload.target
          : String(input.payload.selector ?? input.payload.id ?? "");
      if (rawTarget !== "") {
        const meta = pressesEnter
          ? await this.browserEngine.inspectEnter(rawTarget)
          : await this.browserEngine.inspectTarget(rawTarget);
        if (meta && "found" in meta && meta.found === false) {
          return { status: "error", tier: "tier4_confirm_guard", error: `Element not found for target: ${String(rawTarget)}`, evaluation };
        }
        const targetEval = meta && evaluateClickRisk(meta, this.guardrails);
        if (targetEval?.hardBlocked) {
          return {
            status: "blocked",
            tier: "tier4_confirm_guard",
            error: targetEval.reason,
            evaluation: targetEval,
          };
        }
        if (meta && targetEval?.requiresConfirm && !options?.approvedByUser) {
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

    if (this.askAlways && !options?.approvedByUser && !isReadOnlyTool(input.tool) && !LOOKING_TOOLS.has(browserTool)) {
      const spot = input.payload.target ?? input.payload.selector;
      const meta = /^browser_(?:click|type)$/.test(browserTool) && spot !== undefined ? await this.browserEngine?.inspectTarget(spot as string | number).catch(() => null) : null;
      const reason = "Nobody asked for this step just now, so it needs a yes.";
      return {
        status: "needs_confirm",
        tier: "tier4_confirm_guard",
        proposedAction: {
          id: input.id,
          tool: input.tool,
          title: input.title ?? input.tool,
          target: (meta && "label" in meta && meta.label) || (input.target ?? "Desktop OS"),
          summary: reason,
          payload: input.payload,
          tier: "tier4_confirm_guard",
          risk: "medium",
          requiresConfirm: true,
          reason,
        },
        evaluation: { requiresConfirm: true, hardBlocked: false, risk: "medium", category: "unknown", reason },
      };
    }

    const normalizedTool = input.tool.trim().toLowerCase();
    if (UNIMPLEMENTED_TOOLS.has(normalizedTool) && !FILE_TOOLS.has(normalizedTool) &&
      !PHOTO_TOOLS.has(normalizedTool) && !FORMS_MATH_TOOL_NAMES.has(normalizedTool)) {
      return {
        status: "error",
        tier: "tier4_confirm_guard",
        error: `${normalizedTool} is not available yet — no message was sent and no file or external state was changed.`,
        evaluation,
      };
    }

    if (
      !TIER1_TOOLS.has(normalizedTool) &&
      !TIER2_TOOLS.has(normalizedTool) &&
      !FILE_TOOLS.has(normalizedTool) &&
      !FORMS_MATH_TOOL_NAMES.has(normalizedTool) &&
      !PHOTO_TOOLS.has(normalizedTool) &&
      !TIER3_TOOLS.has(normalizedTool)
    ) {
      return {
        status: "error",
        tier: "tier1_native_api",
        error: `Unsupported tool: ${input.tool} is not available yet.`,
        evaluation,
      };
    }

    const execTier = resolveActionTier(input.tool, false);

    try {
      let output: unknown;
      if (execTier === "tier1_native_api") {
        output = await this.executeTier1(input, options);
      } else if (execTier === "tier2_fs_browser") {
        output = await this.executeTier2(input, options?.signal);
      } else {
        output = await this.executeTier3(input, options);
      }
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
      return { status: "executed", tier: execTier, output, evaluation };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/^(?:Blocked|Stopped by emergency stop|Aborted by user stop)\b/i.test(msg)) {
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

  /**
   * Finds the chat first and only then asks: the person says yes to the name that is really open.
   * A similar name, two equal names or no name never lead to a message.
   */
  private async sendMessage(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<ExecutionResult> {
    const text = String(input.payload.text ?? "").trim();
    const who = String(input.payload.who ?? "").trim();
    const known = who ? this.people?.find(who, String(input.payload.app ?? "").trim() || undefined) : undefined;
    const app = String(input.payload.app ?? "").trim() || known?.app || "";
    const chat = String(input.payload.chat ?? "").trim() || known?.chat || who;
    const files = (Array.isArray(input.payload.files) ? input.payload.files : []).map(String).filter(Boolean);
    const tier = "tier1_native_api" as const;
    const fail = (error: string): ExecutionResult => ({ status: /^(?:Blocked|Stopped|Aborted)/.test(error) ? "blocked" : "error", tier, error });
    if (!app) return fail("Ask the user which app to send it in, for example Telegram or WhatsApp. Nothing was sent.");
    if (!chat) return fail("Ask the user who should get it. Nothing was sent.");
    if (!text && !files.length) return fail("There is nothing to send: give text or files.");
    const paths: string[] = [];
    for (const file of files) {
      const check = validateSafeFsPath(file, { allowHomeRoot: false });
      if (!check.ok) return fail(`Blocked: ${check.reason ?? "this file cannot be sent."}`);
      if (!statSync(check.resolved, { throwIfNoEntry: false })?.isFile()) return fail(`There is no file ${file}. Nothing was sent.`);
      paths.push(check.resolved);
    }

    const hands = this.messengerHands(options);
    try {
      const found = await openChat(hands, app, chat);
      this.assertNotAborted(options);
      if (found.state !== "open") {
        const names = found.found.map((n) => `"${n}"`).join(", ");
        return fail(
          found.state === "choose"
            ? `Several chats are called "${chat}" in ${app}: ${names}. Ask the user which one. Nothing was sent.`
            : `There is no chat called "${chat}" in ${app}.${names ? ` Similar: ${names}.` : ""} Ask the user which chat it is, then call message_send again with who and the exact chat. Nothing was sent.`,
        );
      }
      if (!options?.approvedByUser && text && this.brokeOff?.("message_send", `${app} · ${chat}`) && (await chatShows(hands, text))) {
        return fail(`This message is already in the chat with "${chat}": it went out before the interruption. Tell the user. Nothing was sent again.`);
      }
      if (!options?.approvedByUser && (this.guardrails.alwaysConfirmSend || this.askAlways)) {
        const reason = "Sending an external message or public post requires Confirm approval.";
        const evaluation: ConfirmEvaluation = { requiresConfirm: true, hardBlocked: false, risk: "high", category: "send", reason };
        return {
          status: "needs_confirm",
          tier: "tier4_confirm_guard",
          evaluation,
          proposedAction: {
            id: input.id,
            tool: input.tool,
            title: input.title ?? "Send message",
            target: `${app} · ${chat}`,
            summary: reason,
            payload: { ...(who ? { who } : {}), app, chat, ...(text ? { text } : {}), ...(paths.length ? { files: paths } : {}) },
            tier: "tier4_confirm_guard",
            risk: "high",
            requiresConfirm: true,
            reason,
          },
        };
      }
      // What the person had copied goes back once the message is out.
      const usesClipboard = paths.length > 0 || /[\r\n]/.test(text);
      const copied = usesClipboard
        ? await this.executeTier1({ id: "keep", tool: "clipboard_read", payload: {} }, options).then((r) => String((r as { text?: string })?.text ?? ""), () => "")
        : "";
      let sent: Awaited<ReturnType<typeof sendToOpenChat>>;
      try {
        sent = await sendToOpenChat(hands, app, chat, text, paths);
      } finally {
        if (copied) await this.executeTier1({ id: "restore", tool: "clipboard_write", payload: { text: copied } }).catch(() => undefined);
      }
      if (who) this.people?.remember(who, app, chat);
      return { status: "executed", tier, output: { ...sent, app, chat, files: paths.length } };
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }

  /** Files between this computer and a page or a program: saving them here, or handing the person's own files over. */
  private async moveFiles(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<ExecutionResult> {
    const tool = input.tool.trim().toLowerCase();
    const tier = tool === "file_window" ? ("tier1_native_api" as const) : ("tier2_fs_browser" as const);
    const fail = (error: string): ExecutionResult => ({ status: /^(?:Blocked|Stopped|Aborted)/.test(error) ? "blocked" : "error", tier, error });
    const ask = (target: string, reason: string, payload: Record<string, unknown>, category: ConfirmEvaluation["category"]): ExecutionResult => ({
      status: "needs_confirm",
      tier: "tier4_confirm_guard",
      evaluation: { requiresConfirm: true, hardBlocked: false, risk: "high", category, reason },
      proposedAction: {
        id: input.id, tool: input.tool, title: input.title ?? input.tool, target, summary: reason, payload,
        tier: "tier4_confirm_guard", risk: "high", requiresConfirm: true, reason,
      },
    });
    const list = (value: unknown) => (Array.isArray(value) ? value : value === undefined || value === "" ? [] : [value]);
    const approved = Boolean(options?.approvedByUser);
    try {
      this.assertNotAborted(options);
      if (tool === "browser_download") {
        const browser = (this.browserEngine ??= new CdpBrowserEngine());
        const wanted: { target?: string | number; url?: string }[] = [
          ...list(input.payload.targets ?? input.payload.target).map((t) => ({ target: typeof t === "number" ? t : String(t) })),
          ...list(input.payload.urls ?? input.payload.url).map((u) => ({ url: /^https?:\/\//i.test(String(u)) ? String(u) : `https://${String(u)}` })),
        ].slice(0, 50);
        if (!wanted.length) return fail("Say what to download: the number of a link or button from browser_snapshot, or an address.");
        const folder = input.payload.folder ? saveFolder(String(input.payload.folder)) : downloadsFolder();
        if (!approved) {
          for (const w of wanted) {
            const meta = w.target !== undefined ? await browser.inspectTarget(w.target) : null;
            if (meta && !meta.found) return fail(`There is no "${w.target}" on the page. Take a new browser_snapshot. Nothing was saved.`);
            const risk = meta && evaluateClickRisk(meta, this.guardrails);
            if (risk?.hardBlocked) return fail(`Blocked: ${risk.reason}`);
            if (risk?.requiresConfirm || (w.url && isActionUrl(w.url)) || this.askAlways) {
              return ask(meta?.label ?? w.url ?? "", risk?.reason ?? "Saving this file needs a yes.", input.payload, risk?.category ?? "unknown");
            }
          }
        }
        const saved: SavedFile[] = [];
        const failed: { what: string; error: string }[] = [];
        for (const w of wanted) {
          this.assertNotAborted(options);
          try {
            saved.push(await browser.download(w, folder, options?.signal));
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            if (wanted.length === 1 || /^(?:Blocked|Aborted)/.test(error)) return fail(error);
            failed.push({ what: String(w.target ?? w.url), error });
          }
        }
        if (!saved.length) return fail(failed[0].error);
        return { status: "executed", tier, output: { path: saved[0].path, saved, ...(failed.length ? { failed } : {}) } };
      }

      const files: string[] = [];
      for (const file of list(input.payload.files).map(String)) {
        const check = validateSafeFsPath(file, { allowHomeRoot: false });
        if (!check.ok) return fail(`Blocked: ${check.reason ?? "this file cannot be handed over."}`);
        if (!statSync(check.resolved, { throwIfNoEntry: false })?.isFile()) return fail(`There is no file ${file}. Look for it with fs_search. Nothing was attached.`);
        files.push(check.resolved);
      }

      if (tool === "browser_attach") {
        if (!files.length) return fail("Say which files to attach, with their full paths. fs_search finds them.");
        const browser = (this.browserEngine ??= new CdpBrowserEngine());
        const spot = input.payload.target === undefined ? undefined : typeof input.payload.target === "number" ? input.payload.target : String(input.payload.target);
        const meta = spot === undefined ? null : await browser.inspectTarget(spot);
        if (meta && !meta.found) return fail(`There is no "${spot}" on the page. Take a new browser_snapshot. Nothing was attached.`);
        const risk = meta && evaluateClickRisk(meta, this.guardrails);
        if (risk?.hardBlocked) return fail(`Blocked: ${risk.reason}`);
        if (meta && (meta.submits || risk?.category === "payment" || risk?.category === "delete") && meta.type !== "file") {
          return fail(`"${meta.label}" is the button that finishes the form, not the place for files. Attach to the field or the "add file" button. Nothing was attached.`);
        }
        if (!approved && (this.guardrails.alwaysConfirmSend || this.askAlways)) {
          const page = (await browser.openPageUrl()) ?? "";
          const site = page ? new URL(page).host || "the open page" : "the open page";
          return ask(site, "A site can receive the file as soon as it is attached.", { files, ...(spot === undefined ? {} : { target: spot }), site }, "send");
        }
        // The question named a site. If another page is open by now, the files do not go there.
        if (approved && typeof input.payload.site === "string") {
          const page = (await browser.openPageUrl()) ?? "";
          if (page && (new URL(page).host || "the open page") !== input.payload.site) return fail(`Another page is open now, not ${input.payload.site}. Nothing was attached.`);
        }
        const done = await browser.attach(spot, files, options?.signal);
        return {
          status: "executed", tier,
          output: { ...done, ...(done.verified ? {} : { note: "The page does not show the file. Look with browser_snapshot before you say it is attached, and do not attach it twice." }) },
        };
      }

      const saveAs = String(input.payload.saveAs ?? "").trim();
      if (Boolean(saveAs) === files.length > 0) return fail("Give either files to choose or saveAs with the full path for the new file.");
      let paths = files;
      if (saveAs) {
        const target = path.join(saveFolder(path.dirname(saveAs)), path.basename(saveAs));
        const check = validateSafeFsPath(target, { allowHomeRoot: false });
        if (!check.ok) return fail(`Blocked: ${check.reason ?? "this place is protected."}`);
        if (statSync(check.resolved, { throwIfNoEntry: false })) return fail(`There is already a file ${check.resolved}. Choose another name. Nothing was saved.`);
        paths = [check.resolved];
      }
      const hands = this.messengerHands(options);
      if (!approved && (this.askAlways || (files.length > 0 && this.guardrails.alwaysConfirmSend))) {
        const front = await hands.front();
        return ask(front.appName || front.title, saveAs ? "Saving this file needs a yes." : "The program or site receives the file as soon as it is chosen.", input.payload, saveAs ? "unknown" : "send");
      }
      const done = await answerFileWindow({ adapter: this.nativeUiAdapter, platform: this.platform, front: hands.front, wait: hands.wait }, paths);
      if (saveAs && done.verified) {
        for (let i = 0; i < 20 && !statSync(paths[0], { throwIfNoEntry: false }); i++) await hands.wait(250);
        const there = statSync(paths[0], { throwIfNoEntry: false });
        return { status: "executed", tier, output: { ...done, path: paths[0], verified: Boolean(there), ...(there ? {} : { note: "The file is not there yet. The program may still be writing it or may have added its own ending to the name." }) } };
      }
      return { status: "executed", tier, output: { ...done, chosen: paths, ...(done.verified ? {} : { note: "The window is still open. Look at it before going on." }) } };
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }

  private messengerHands(options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal }): MessengerHands {
    const signal = options?.signal;
    const see = this.visionAdapter;
    return {
      adapter: this.nativeUiAdapter,
      pasteKeys: this.platform === "darwin" ? "Cmd+V" : "Ctrl+V",
      focusApp: async (app) => {
        await this.executeTier1({ id: "focus", tool: "app_focus", payload: { app } }, options);
      },
      front: () => this.ensureSafeActiveNativeWindow(undefined, { ...options, approvedByUser: false }),
      wait: async (ms) => {
        await new Promise((resolve) => setTimeout(resolve, ms));
        this.assertNotAborted(options);
      },
      locate: async (what) => {
        const seen = await see?.captureAndAnalyze(what, { mode: "locate", target: what, signal });
        return seen && seen.targetFound !== false ? (seen.suggestedPhysicalPoint ?? seen.suggestedPoint ?? null) : null;
      },
      read: async (question) => (see ? (await see.captureAndAnalyze(question, { mode: "inspect", signal })).summary.trim() : null),
      copyText: async (text) => {
        await this.executeTier1({ id: "copy", tool: "clipboard_write", payload: { text } }, options);
      },
      copyFiles: (paths) => this.copyFiles(paths),
    };
  }

  /** Files on the clipboard can be pasted into any messenger, like after "Copy" in the file manager. */
  private async copyFiles(paths: string[]): Promise<void> {
    if (this.platform === "darwin") {
      const list = paths.map((p) => `(POSIX file ${quoteAppleScript(p)}) as alias`).join(", ");
      // Several files need the system's own clipboard: AppleScript alone keeps only one.
      await this.runCmd("osascript", [
        "-l", "JavaScript", "-e",
        `ObjC.import("AppKit"); const p = $.NSPasteboard.generalPasteboard; p.clearContents; p.writeObjects($(${JSON.stringify(paths)}.map((f) => $.NSURL.fileURLWithPath(f))));`,
      ]).catch(() => this.runCmd("osascript", ["-e", `set the clipboard to ${list}`]));
      return;
    }
    if (this.platform === "win32") {
      await this.runCmd("powershell.exe", ["-NoProfile", "-STA", "-Command", `Set-Clipboard -LiteralPath ${paths.map((p) => quotePowerShell(p)).join(", ")}`]);
      return;
    }
    const uris = paths.map((p) => pathToFileURL(p).href).join("\r\n");
    await this.runCmd("wl-copy", ["--type", "text/uri-list"], uris).catch(() =>
      this.runCmd("xclip", ["-selection", "clipboard", "-t", "text/uri-list"], uris),
    );
  }

  private assertNotAborted(options?: { isAborted?: () => boolean; signal?: AbortSignal }): void {
    if (options?.isAborted?.() || this.isAbortedCheck?.() || options?.signal?.aborted) {
      throw new Error("Aborted by user stop.");
    }
  }

  /**
   * SayDone's own panel is often in front: the person typed a command into it or clicked "Yes".
   * The AI may never use that panel, but it may leave it: for the program the step names, or else
   * for the program the person used last. Every check that follows is made on that program.
   */
  private async leaveOwnWindow(
    active: NativeWindowInfo | null,
    options?: { approvedByUser?: boolean; signal?: AbortSignal },
    expectedWindow?: string,
  ): Promise<NativeWindowInfo | null> {
    if (active?.pid !== process.pid) {
      this.lastOtherWindow = active;
      return active;
    }
    const named = expectedWindow?.trim();
    const target = named || this.lastOtherWindow?.title || this.lastOtherWindow?.appName;
    if (!target) return active;
    const moved = await this.nativeUiAdapter.focusWindow(target, options?.signal).catch(() => null);
    if (!moved && named) return active;
    await new Promise((resolve) => setTimeout(resolve, 150));
    const now = await this.nativeUiAdapter.getActiveWindow(options?.signal);
    if (now && now.pid !== process.pid) this.lastOtherWindow = now;
    return now;
  }

  /** Says which other windows are open, so that the AI can name the one it means. */
  private async ownWindowInFront(signal?: AbortSignal): Promise<Error> {
    const others = (await this.nativeUiAdapter.listWindows(signal).catch(() => []))
      .filter((w) => w.pid !== process.pid && (w.title || w.appName))
      .slice(0, 12)
      .map((w) => `"${w.title || w.appName}"`);
    return new Error(
      "Blocked: SayDone's own window is in front, and only the person may use it. " +
        (others.length
          ? `Name the program this step is for in expectedWindow and SayDone will go to it. Open windows: ${others.join(", ")}.`
          : "Bring the other program to the front first."),
    );
  }

  private async ensureSafeActiveNativeWindow(
    expectedWindow?: string,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<NativeWindowInfo> {
    this.assertNotAborted(options);
    const avail = await this.nativeUiAdapter.isAvailable(options?.signal);
    if (!avail.available) {
      throw new Error(
        avail.reason ?? `Native app UI control is not available on ${this.platform} yet.`,
      );
    }

    const active = await this.leaveOwnWindow(await this.nativeUiAdapter.getActiveWindow(options?.signal), options, expectedWindow);
    const sens = checkSensitiveSurface(
      active
        ? {
            appName: active.appName,
            windowTitle: active.title,
            wmClass: active.wmClass,
          }
        : null,
    );
    if (sens.blocked || !active) {
      throw new Error(
        sens.reason ?? "Blocked (fail-closed): cannot verify active window as non-sensitive.",
      );
    }

    // No AI may press the buttons that ask the person for permission, or change SayDone's own settings.
    if (active.pid === process.pid) {
      throw await this.ownWindowInFront(options?.signal);
    }

    if (active.isElevated) {
      throw new Error(
        `Blocked (fail-closed): active window "${active.title || active.appName}" is running as Administrator (elevated). Windows UIPI prevents non-elevated automation.`,
      );
    }

    if (expectedWindow && expectedWindow.trim()) {
      const needle = expectedWindow.trim().toLowerCase();
      const hay = `${active.title} ${active.appName} ${active.wmClass ?? ""}`.toLowerCase();
      if (!hay.includes(needle)) {
        throw new Error(
          `Wrong active window: expected "${expectedWindow}", but active window is "${active.title || active.appName}".`,
        );
      }
    }

    return active;
  }

  /** Finds an element of the active window by id or name, through accessibility or else by sight. */
  private async locateForDrag(
    query: { elementId?: string; name?: string },
    elements: NativeUiElement[],
    active: NativeWindowInfo,
    options?: { isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<{ label: string; point: { x: number; y: number } }> {
    const el = findMatchingNativeElements(elements, query)[0];
    if (el) {
      if (el.isPassword || el.isSensitive) {
        throw new Error(`Blocked (fail-closed): cannot drag a password or sensitive element ("${el.name || el.role}").`);
      }
      return { label: el.name || el.role, point: centerOf(el.bounds) };
    }
    if (query.name && this.visionAdapter) {
      const located = await this.visionAdapter.captureAndAnalyze(query.name, {
        mode: "locate",
        target: query.name,
        expectedWindow: active.title || active.appName,
        signal: options?.signal,
      });
      this.assertNotAborted(options);
      const point = located.suggestedPhysicalPoint ?? located.suggestedPoint;
      if (located.targetFound !== false && point) {
        return { label: located.targetLabel || query.name, point };
      }
    }
    throw new Error(`"${query.name || query.elementId}" not found in "${active.title || active.appName}".`);
  }

  private async executeNativeDrag(
    input: ToolCallInput,
    active: NativeWindowInfo,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<unknown> {
    const text = (key: string) => {
      const v = input.payload[key];
      return typeof v === "string" && v.trim() ? v.trim() : undefined;
    };
    const dx = Number(input.payload.dx ?? 0);
    const dy = Number(input.payload.dy ?? 0);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error("native_drag: dx and dy must be numbers.");

    const from = { elementId: text("elementId"), name: text("name") };
    const to = { elementId: text("toElementId"), name: text("toName") };
    const toWindow = text("toWindow");
    const byElement = Boolean(to.elementId || to.name);
    if (!from.elementId && !from.name) throw new Error("native_drag requires name or elementId of what to drag.");
    if ([byElement, Boolean(toWindow), dx !== 0 || dy !== 0].filter(Boolean).length !== 1) {
      throw new Error("native_drag requires exactly one destination: toName, toWindow, or dx/dy.");
    }

    const tree = await this.nativeUiAdapter.getElementTree({ windowId: active.id, signal: options?.signal });
    this.assertNotAborted(options);
    const source = await this.locateForDrag(from, tree.elements, active, options);

    const checkDropWindow = (win: NativeWindowInfo) => {
      const sens = checkSensitiveSurface({ appName: win.appName, windowTitle: win.title, wmClass: win.wmClass });
      if (sens.blocked) throw new Error(sens.reason ?? "Blocked (fail-closed): the target window is sensitive.");
      // Dropping into a chat, a mail or a web page can send or upload the file.
      return `Dropping "${source.label}" into "${win.title || win.appName}" can send, upload or move it and requires Confirm approval.`;
    };

    let target: { label: string; point: { x: number; y: number } };
    let reason: string | undefined;
    let risk: RiskLevel = "high";
    if (toWindow) {
      const needle = toWindow.toLowerCase();
      const windows = await this.nativeUiAdapter.listWindows(options?.signal);
      this.assertNotAborted(options);
      const win = windows.find(
        (w) => w.id !== active.id && `${w.title} ${w.appName} ${w.wmClass ?? ""}`.toLowerCase().includes(needle),
      );
      if (!win) throw new Error(`No other open window matches "${toWindow}".`);
      reason = checkDropWindow(win);
      target = { label: win.title || win.appName, point: centerOf(win.bounds) };
      if (contains(active.bounds, target.point)) {
        throw new Error(`"${target.label}" is covered by the active window. Place the windows side by side first.`);
      }
    } else if (byElement) {
      target = await this.locateForDrag(to, tree.elements, active, options);
    } else {
      target = {
        label: `${dx} px right, ${dy} px down`,
        point: { x: source.point.x + Math.round(dx), y: source.point.y + Math.round(dy) },
      };
      if (!contains(active.bounds, target.point)) {
        const windows = await this.nativeUiAdapter.listWindows(options?.signal);
        this.assertNotAborted(options);
        const under = windows.find((w) => w.id !== active.id && contains(w.bounds, target.point));
        if (under) reason = checkDropWindow(under);
      }
    }

    // A distance in pixels can also end on a named control, such as the trash.
    const dropLabels = byElement
      ? [target.label]
      : toWindow
        ? []
        : tree.elements.filter((el) => contains(el.bounds, target.point)).map((el) => el.name);
    if (dropLabels.some((label) => TRASH_LABEL.test(label))) {
      reason = `Dragging "${source.label}" to the trash deletes it and requires Confirm approval.`;
    }
    for (const label of [source.label, ...dropLabels]) {
      const risky = evaluateBrowserTargetRisk({ label, isPassword: isPasswordFieldDescriptor({ label }) }, this.guardrails);
      if (risky?.hardBlocked) throw new Error(risky.reason);
      if (risky?.requiresConfirm && risky.risk === "critical") risk = "critical";
      if (risky?.requiresConfirm) reason ??= risky.reason;
    }
    if (reason && !options?.approvedByUser) {
      return {
        __needsConfirm: true as const,
        proposedAction: {
          id: input.id,
          tool: input.tool,
          title: `Drag "${source.label}"`,
          target: `${source.label} → ${target.label}`,
          summary: reason,
          payload: input.payload,
          tier: "tier4_confirm_guard" as const,
          risk,
          requiresConfirm: true,
          reason,
        },
        evaluation: { requiresConfirm: true, hardBlocked: false, risk, category: "delete" as const, reason },
      };
    }

    const fingerprint = async (win: NativeWindowInfo | null) =>
      win && this.nativeUiAdapter.captureWindowFingerprint
        ? this.nativeUiAdapter.captureWindowFingerprint(win, options?.signal)
        : null;
    const beforeFp = await fingerprint(active);
    this.assertNotAborted(options);
    await this.nativeUiAdapter.drag(source.point, target.point, options?.signal);
    this.assertNotAborted(options);
    const seen = await this.seeResult({ kind: "other", before: tree, beforeFp }, options);
    return {
      backend: this.nativeUiAdapter.backend,
      dragged: source.label,
      to: target.label,
      from: source.point,
      point: target.point,
      ...seen,
    };
  }

  /** The one control that fits. Stops instead of guessing between several, or using one that is switched off. */
  private chooseElement(
    elements: NativeUiElement[],
    query: { elementId?: string; name?: string; role?: string },
  ): NativeUiElement | undefined {
    const pick = pickElement(elements, query);
    if (pick.kind === "none") return undefined;
    if (pick.kind === "several") throw new Error(describeSeveral(query.name ?? "", pick.elements));
    if (isDisabled(pick.element)) {
      throw new Error(`"${pick.element.name || pick.element.role}" is switched off in this program right now. Nothing was clicked.`);
    }
    return pick.element;
  }

  private async readMap(options?: { isAborted?: () => boolean; signal?: AbortSignal }): Promise<NativeElementTreeResult | undefined> {
    try {
      return await this.nativeUiAdapter.getElementTree({ maxNodes: MAP_NODES, signal: options?.signal });
    } catch {
      return undefined;
    } finally {
      this.assertNotAborted(options);
    }
  }

  /** Watches the window after an action until it answers, or for about two seconds, and says what happened. */
  private async seeResult(
    action: {
      kind: "click" | "type" | "other";
      before?: NativeElementTreeResult;
      beforeFp: string | null;
      target?: NativeUiElement;
      typed?: string;
      replaced?: boolean;
      entered?: boolean;
    },
    options?: { isAborted?: () => boolean; signal?: AbortSignal },
  ) {
    const { before, beforeFp } = action;
    // After Enter the field is often emptied, so only the window can tell.
    const kind = action.kind === "type" && (action.entered || !action.typed) ? "other" : action.kind;
    const judged = (after: NativeElementTreeResult, pictureChanged?: boolean) =>
      judge({ kind, target: action.target, before: before!, after, pictureChanged, typed: action.typed, replaced: action.replaced });

    let after: NativeElementTreeResult | undefined;
    let outcome: ActionOutcome | undefined;
    if (before) {
      for (const pause of RESULT_PAUSES_MS) {
        await new Promise((resolve) => setTimeout(resolve, pause));
        this.assertNotAborted(options);
        after = await this.readMap(options);
        if (!after) break;
        outcome = judged(after);
        if (outcome.result === "error_on_screen" || (kind === "type" && outcome.result === "confirmed")) break;
        if (isDone(outcome)) {
          // An error message can follow the first change.
          await new Promise((resolve) => setTimeout(resolve, 250));
          const later = await this.readMap(options);
          const second = later && judged(later);
          if (second?.result === "error_on_screen") outcome = second;
          after = later ?? after;
          break;
        }
      }
    }
    const window = after?.window ?? (await this.nativeUiAdapter.getActiveWindow(options?.signal));
    const afterFp =
      beforeFp && window && this.nativeUiAdapter.captureWindowFingerprint
        ? await this.nativeUiAdapter.captureWindowFingerprint(window, options?.signal)
        : null;
    this.assertNotAborted(options);
    const screenChanged = beforeFp && afterFp ? beforeFp !== afterFp : undefined;
    if (!outcome || !after) {
      outcome = { result: "unclear", note: "This program does not tell what is in its window. Look at the screen before saying that it is done." };
    } else if (!isDone(outcome) && outcome.result !== "error_on_screen") {
      outcome = judged(after, screenChanged);
    }
    return {
      verified: isDone(outcome),
      outcome,
      screenChanged,
      activeWindowAfter: window ? { title: window.title, appName: window.appName } : null,
    };
  }

  private async executeNativeTool(
    tool: string,
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<unknown> {
    const expectedWindow =
      typeof input.payload.expectedWindow === "string"
        ? input.payload.expectedWindow
        : typeof input.payload.app === "string"
          ? input.payload.app
          : undefined;

    const active = await this.ensureSafeActiveNativeWindow(expectedWindow, options);

    if (tool === "native_inspect") {
      const tree = await this.nativeUiAdapter.getElementTree({
        windowId: active.id,
        maxNodes: typeof input.payload.maxNodes === "number" ? input.payload.maxNodes : 120,
        signal: options?.signal,
      });
      this.assertNotAborted(options);
      if (tree.hasUnmaskablePasswordField) {
        throw new Error(
          "Blocked (fail-closed): password field detected whose bounds could not be reliably determined.",
        );
      }

      let visionFallback: unknown;
      const useVision = input.payload.useVisionFallback !== false;
      if (tree.elements.length === 0 && useVision && this.visionAdapter) {
        visionFallback = await this.visionAdapter.captureAndAnalyze(
          String(input.payload.prompt ?? "Describe the active window and its interactive controls."),
          {
            mode: "inspect",
            expectedWindow: expectedWindow ?? (active.title || active.appName),
            signal: options?.signal,
          },
        );
      }

      return {
        backend: this.nativeUiAdapter.backend,
        window: tree.window,
        source: tree.source,
        atSpiAvailable: tree.atSpiAvailable,
        atSpiReason: tree.atSpiReason,
        elementCount: tree.elements.length,
        passwordFieldCount: tree.passwordFieldBounds.length,
        elements: tree.elements.map((e) => ({
          id: e.id,
          name: e.name,
          role: e.role,
          bounds: e.bounds,
          states: e.states,
          isPassword: e.isPassword,
          actions: e.actions,
        })),
        ...(visionFallback ? { visionFallback } : {}),
      };
    }

    if (tool === "native_find_elements") {
      const name = typeof input.payload.name === "string" ? input.payload.name : undefined;
      const role = typeof input.payload.role === "string" ? input.payload.role : undefined;
      const tree = await this.nativeUiAdapter.getElementTree({
        windowId: active.id,
        signal: options?.signal,
      });
      this.assertNotAborted(options);
      const matches = findMatchingNativeElements(tree.elements, { name, role });

      if (matches.length === 0 && this.visionAdapter && name) {
        const located = await this.visionAdapter.captureAndAnalyze(name, {
          mode: "locate",
          target: name,
          expectedWindow: expectedWindow ?? (active.title || active.appName),
          signal: options?.signal,
        });
        if (located.targetFound !== false && located.suggestedPoint) {
          return {
            backend: this.nativeUiAdapter.backend,
            window: active,
            source: "vision-fallback",
            matches: [
              {
                id: "vision_1",
                name: located.targetLabel || name,
                role: role || "unknown",
                point: located.suggestedPhysicalPoint ?? located.suggestedPoint,
                bounds: located.suggestedBox,
                source: "vision",
              },
            ],
          };
        }
      }

      return {
        backend: this.nativeUiAdapter.backend,
        window: active,
        source: tree.source,
        matches: matches.map((e) => ({
          id: e.id,
          name: e.name,
          role: e.role,
          bounds: e.bounds,
          isPassword: e.isPassword,
          actions: e.actions,
          source: e.source,
        })),
      };
    }

    if (tool === "native_click") {
      const elementId = typeof input.payload.elementId === "string" ? input.payload.elementId : undefined;
      const name =
        typeof input.payload.name === "string"
          ? input.payload.name
          : typeof input.payload.target === "string"
            ? input.payload.target
            : undefined;
      const role = typeof input.payload.role === "string" ? input.payload.role : undefined;
      const button = (input.payload.button === "right" || input.payload.button === "middle"
        ? input.payload.button
        : "left") as "left" | "right" | "middle";
      const doubleClick = Boolean(input.payload.doubleClick);

      if (!elementId && !name && !role) {
        throw new Error("native_click requires elementId, name, or target.");
      }

      let tree = await this.nativeUiAdapter.getElementTree({
        windowId: active.id,
        maxNodes: MAP_NODES,
        signal: options?.signal,
      });
      this.assertNotAborted(options);

      let matchedEl = this.chooseElement(tree.elements, { elementId, name, role });
      if (matchedEl && isOutOfView(matchedEl)) {
        const hidden = matchedEl;
        await this.nativeUiAdapter.revealElement?.(hidden, options?.signal);
        tree = await this.nativeUiAdapter.getElementTree({ windowId: active.id, maxNodes: MAP_NODES, signal: options?.signal });
        this.assertNotAborted(options);
        matchedEl = tree.elements.find((el) => el.role === hidden.role && el.name === hidden.name && !isOutOfView(el));
        if (!matchedEl) throw new Error(`"${hidden.name || hidden.role}" is there, but out of view. Scroll to it first. Nothing was clicked.`);
      }
      let clickPoint: { x: number; y: number } | undefined;
      let resolvedLabel = matchedEl?.name || name || elementId || "";
      let resolutionSource: "at-spi" | "uia" | "ax" | "vision-fallback" =
        this.platform === "win32" ? "uia" : this.platform === "darwin" ? "ax" : "at-spi";

      if (matchedEl) {
        if (matchedEl.isPassword || matchedEl.isSensitive) {
          throw new Error(
            `Blocked (fail-closed): cannot click password or sensitive element ("${matchedEl.name || matchedEl.role}").`,
          );
        }
        clickPoint = {
          x: Math.round(matchedEl.bounds.x + matchedEl.bounds.width / 2),
          y: Math.round(matchedEl.bounds.y + matchedEl.bounds.height / 2),
        };
      } else if (this.visionAdapter && name) {
        resolutionSource = "vision-fallback";
        const located = await this.visionAdapter.captureAndAnalyze(name, {
          mode: "locate",
          target: name,
          expectedWindow: expectedWindow ?? (active.title || active.appName),
          signal: options?.signal,
        });
        this.assertNotAborted(options);
        if (located.targetFound === false || !located.suggestedPoint) {
          throw new Error(
            `Element "${name}" not found in "${active.title || active.appName}" via AT-SPI or Screen Vision.`,
          );
        }
        resolvedLabel = located.targetLabel || name;
        clickPoint = located.suggestedPhysicalPoint ?? located.suggestedPoint;
      } else {
        throw new Error(
          `Element "${name || elementId || role}" not found in "${active.title || active.appName}".`,
        );
      }

      // Known send / delete / pay targets ask, and so does anything SayDone does not recognise.
      // A right click only opens a menu.
      const nativeMeta = {
        label: resolvedLabel,
        role: matchedEl?.role,
        texts: matchedEl?.description ? [matchedEl.description] : [],
        isPassword: isPasswordFieldDescriptor({ label: resolvedLabel }),
      };
      const targetEval = (button === "right" ? evaluateBrowserTargetRisk : evaluateClickRisk)(
        nativeMeta,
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
            title: input.title ?? `Confirm native click "${resolvedLabel}"`,
            target: resolvedLabel,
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

      const beforeFp = this.nativeUiAdapter.captureWindowFingerprint
        ? await this.nativeUiAdapter.captureWindowFingerprint(active, options?.signal)
        : null;
      this.assertNotAborted(options);

      let method: string = this.platform === "win32" ? "sendinput" : this.platform === "darwin" ? "cgevent" : "xdotool";
      if (matchedEl && button === "left" && !doubleClick) {
        const res = await this.nativeUiAdapter.clickElement(matchedEl, options?.signal);
        method = res.method;
        clickPoint = res.point;
      } else if (clickPoint) {
        await this.nativeUiAdapter.clickPoint(clickPoint.x, clickPoint.y, {
          button,
          doubleClick,
          signal: options?.signal,
        });
      }

      this.assertNotAborted(options);
      const seen = await this.seeResult({ kind: "click", before: tree, beforeFp, target: matchedEl }, options);

      return {
        backend: this.nativeUiAdapter.backend,
        resolutionSource,
        method,
        clicked: resolvedLabel,
        point: clickPoint,
        ...seen,
      };
    }

    if (tool === "native_type") {
      const text = String(input.payload.text ?? "");
      const elementId = typeof input.payload.elementId === "string" ? input.payload.elementId : undefined;
      const name =
        typeof input.payload.name === "string"
          ? input.payload.name
          : typeof input.payload.target === "string"
            ? input.payload.target
            : undefined;
      const role = typeof input.payload.role === "string" ? input.payload.role : undefined;
      const pressEnter = Boolean(input.payload.pressEnter);
      const clearFirst = Boolean(input.payload.clearFirst);

      if (name && isPasswordFieldDescriptor({ label: name })) {
        throw new Error(
          `Blocked (fail-closed): cannot type into password or sensitive field ("${name}").`,
        );
      }

      const before = await this.readMap(options);
      const focused = before?.elements.find((el) => el.states.includes("focused") && (el.role === "text" || el.isPassword));
      if (!elementId && !name && !role && focused && (focused.isPassword || focused.isSensitive)) {
        throw new Error("Blocked (fail-closed): the cursor is in a password or sensitive field.");
      }

      let matchedEl: NativeUiElement | undefined;
      let targetPoint: { x: number; y: number } | undefined;
      let resolutionSource: "at-spi" | "uia" | "ax" | "vision-fallback" | "focused-control" = "focused-control";
      let resolvedLabel = name || elementId || "focused control";

      if (elementId || name || role) {
        matchedEl = this.chooseElement(before?.elements ?? [], { elementId, name, role });
        if (matchedEl) {
          if (matchedEl.isPassword || matchedEl.isSensitive) {
            throw new Error(
              `Blocked (fail-closed): cannot type into password or sensitive field ("${matchedEl.name || matchedEl.role}").`,
            );
          }
          resolutionSource = this.platform === "win32" ? "uia" : this.platform === "darwin" ? "ax" : "at-spi";
          resolvedLabel = matchedEl.name || resolvedLabel;
        } else if (this.visionAdapter && name) {
          resolutionSource = "vision-fallback";
          const located = await this.visionAdapter.captureAndAnalyze(name, {
            mode: "locate",
            target: name,
            expectedWindow: expectedWindow ?? (active.title || active.appName),
            signal: options?.signal,
          });
          this.assertNotAborted(options);
          if (located.targetFound === false || !located.suggestedPoint) {
            throw new Error(
              `Input target "${name}" not found in "${active.title || active.appName}" via AT-SPI or Screen Vision.`,
            );
          }
          resolvedLabel = located.targetLabel || name;
          if (isPasswordFieldDescriptor({ label: resolvedLabel })) {
            throw new Error(
              `Blocked (fail-closed): cannot type into password or sensitive field ("${resolvedLabel}").`,
            );
          }
          targetPoint = located.suggestedPhysicalPoint ?? located.suggestedPoint;
        } else {
          throw new Error(
            `Input target "${name || elementId || role}" not found in "${active.title || active.appName}".`,
          );
        }
      }

      // A typed line break is an Enter key press in other programs; Tab and a lone space press buttons too.
      if (pressEnter || textPressesKeys(text)) {
        const targetEval = evaluateEnterRisk(matchedEl?.name || name, this.guardrails);
        if (targetEval?.requiresConfirm && !options?.approvedByUser) {
          return {
            __needsConfirm: true as const,
            proposedAction: {
              id: input.id,
              tool: input.tool,
              title: input.title ?? `Confirm submit in "${resolvedLabel}"`,
              target: resolvedLabel,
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
      }

      const beforeFp = this.nativeUiAdapter.captureWindowFingerprint
        ? await this.nativeUiAdapter.captureWindowFingerprint(active, options?.signal)
        : null;
      this.assertNotAborted(options);

      await this.nativeUiAdapter.typeText(text, {
        element: matchedEl,
        point: targetPoint,
        pressEnter,
        clearFirst,
        signal: options?.signal,
      });

      this.assertNotAborted(options);
      const seen = await this.seeResult({ kind: "type", before, beforeFp, target: matchedEl ?? focused, typed: text, replaced: clearFirst, entered: pressEnter }, options);

      return {
        backend: this.nativeUiAdapter.backend,
        resolutionSource,
        target: resolvedLabel,
        typedLength: text.length,
        pressEnter,
        ...seen,
      };
    }

    if (tool === "native_drag") {
      return this.executeNativeDrag(input, active, options);
    }

    if (tool === "native_scroll") {
      const dir = String(input.payload.direction ?? "down").toLowerCase();
      if (!["up", "down", "left", "right"].includes(dir)) {
        throw new Error(`Invalid scroll direction: ${dir}`);
      }
      const amount = typeof input.payload.amount === "number" ? input.payload.amount : 5;
      const point = {
        x: Math.round(active.bounds.x + active.bounds.width / 2),
        y: Math.round(active.bounds.y + active.bounds.height / 2),
      };

      const before = await this.readMap(options);
      const beforeFp = this.nativeUiAdapter.captureWindowFingerprint
        ? await this.nativeUiAdapter.captureWindowFingerprint(active, options?.signal)
        : null;
      this.assertNotAborted(options);

      await this.nativeUiAdapter.scroll(
        dir as "up" | "down" | "left" | "right",
        amount,
        point,
        options?.signal,
      );

      this.assertNotAborted(options);
      const seen = await this.seeResult({ kind: "other", before, beforeFp }, options);

      return {
        backend: this.nativeUiAdapter.backend,
        direction: dir,
        amount,
        point,
        ...seen,
      };
    }

    if (tool === "native_hotkey") {
      const keys = String(input.payload.keys ?? "").trim();
      if (!keys) throw new Error("native_hotkey requires keys (e.g. 'Ctrl+A', 'Return').");

      if (
        hotkeyNeedsConfirm(keys) &&
        !options?.approvedByUser
      ) {
        return {
          __needsConfirm: true as const,
          proposedAction: {
            id: input.id,
            tool: input.tool,
            title: input.title ?? `Confirm hotkey "${keys}"`,
            target: active.title || active.appName,
            summary: `Pressing "${keys}" in "${active.title || active.appName}" may close, delete, or submit data and requires Confirm approval.`,
            payload: input.payload,
            tier: "tier4_confirm_guard" as const,
            risk: "high" as const,
            requiresConfirm: true,
            reason: `Hotkey "${keys}" requires explicit human confirmation.`,
          },
          evaluation: {
            requiresConfirm: true,
            hardBlocked: false,
            risk: "high" as const,
            category: "delete" as const,
            reason: `Hotkey "${keys}" requires explicit human confirmation.`,
          },
        };
      }

      const before = await this.readMap(options);
      const beforeFp = this.nativeUiAdapter.captureWindowFingerprint
        ? await this.nativeUiAdapter.captureWindowFingerprint(active, options?.signal)
        : null;
      this.assertNotAborted(options);

      await this.nativeUiAdapter.pressHotkey(keys, options?.signal);

      this.assertNotAborted(options);
      const seen = await this.seeResult({ kind: "other", before, beforeFp }, options);

      return {
        backend: this.nativeUiAdapter.backend,
        keys,
        ...seen,
      };
    }

    throw new Error(`Unsupported native tool: ${tool}`);
  }

  private async executeTier1(
    input: ToolCallInput,
    options?: { approvedByUser?: boolean; isAborted?: () => boolean; signal?: AbortSignal },
  ): Promise<unknown> {
    const tool = input.tool.toLowerCase();

    if (tool.startsWith("native_")) {
      return this.executeNativeTool(tool, input, options);
    }

    if (tool === "app_focus" || tool === "app_open") {
      const appName = String(input.payload.app ?? input.target ?? "").trim();
      if (!appName) throw new Error("Missing app name");

      if (this.platform === "darwin") {
        await this.runCmd("open", ["-a", appName]);
        return { focused: appName, backend: "macos-open" };
      }
      if (this.platform === "win32") {
        const safe = quotePowerShell(appName);
        await this.runCmd("powershell.exe", [
          "-NoProfile",
          "-Command",
          `$p = Get-Process -Name ${safe} -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { (New-Object -ComObject WScript.Shell).AppActivate($p.Id) } else { Start-Process ${safe} }`,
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
        await this.runCmd("powershell.exe", ["-NoProfile", "-Command", `Start-Process ${quotePowerShell(url)}`]);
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
      // With SayDone's own panel in front, the windows the person works in are the useful answer.
      const all = await this.nativeUiAdapter.listWindows(options?.signal).catch(() => []);
      const own = all.some((w) => w.pid === process.pid && w.title === stdout.trim());
      const others = all.filter((w) => w.pid !== process.pid && w.title).map((w) => w.title).slice(0, 12);
      return own
        ? { activeApp: stdout.trim(), ownPanelInFront: true, lastUsed: this.lastOtherWindow?.title ?? null, otherWindows: others, backend: "linux-xdotool" }
        : { activeApp: stdout.trim(), otherWindows: others.filter((t) => t !== stdout.trim()), backend: "linux-xdotool" };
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
          `Set-Clipboard -Value ${quotePowerShell(text)}`,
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
        await this.runCmd("osascript", ["-e", `display notification ${quoteAppleScript(body)} with title ${quoteAppleScript(title)}`]);
        return { notified: true, backend: "macos-osascript" };
      }
      if (this.platform === "win32") {
        await this.runCmd("powershell.exe", [
          "-NoProfile",
          "-Command",
          [
            "$ErrorActionPreference = 'Stop'",
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
            "$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
            "$nodes = $xml.GetElementsByTagName('text')",
            `$nodes.Item(0).AppendChild($xml.CreateTextNode(${quotePowerShell(title)})) | Out-Null`,
            `$nodes.Item(1).AppendChild($xml.CreateTextNode(${quotePowerShell(body)})) | Out-Null`,
            "$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
            "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))",
          ].join("; "),
        ]);
        return { notified: true, backend: "windows-toast" };
      }
      await this.runCmd("notify-send", ["--", title, body]);
      return { notified: true, backend: "linux-notify-send" };
    }

    throw new Error(`Unsupported Tier 1 tool: ${tool}`);
  }

  private async executeTier2(input: ToolCallInput, signal?: AbortSignal): Promise<unknown> {
    const tool = input.tool.toLowerCase();

    if (FILE_TOOLS.has(tool)) {
      return this.fileOps.execute(tool, input.payload, signal);
    }
    if (PHOTO_TOOLS.has(tool)) {
      if (!this.photoEngine) {
        throw new Error("Photo engine is not initialized.");
      }
      return executePhotoTool(this.photoEngine, tool, input.payload);
    }
    if (FORMS_MATH_TOOL_NAMES.has(tool)) {
      return this.formsMath.execute(tool, input.payload);
    }

    if (tool.startsWith("browser_") && tool !== "browser_group_tabs" && tool !== "browser_list_tabs") {
      const browser = (this.browserEngine ??= new CdpBrowserEngine());
      // Whatever shows the page to the AI also says when the page asks to confirm a human.
      const seen = async <T extends object>(shown: Promise<T>): Promise<T> => {
        const result = await shown;
        // The page was read already: a failed look for a human check must not lose that.
        const check = await Promise.resolve().then(() => browser.humanCheck()).catch(() => null);
        return check ? { ...result, humanCheck: humanCheckNote(check) } : result;
      };
      if (tool === "browser_navigate") {
        const opened = await seen(browser.navigate(String(input.payload.url ?? "")));
        // Windows may keep the browser behind the window that was in front; then SayDone brings it forward itself.
        // The browser's own word is not enough here: it can believe it is in front while Windows shows another window.
        if (process.platform === "win32") {
          const title = opened.title.trim();
          const needle = title.length >= 4 ? title : "Google Chrome";
          const front = await this.nativeUiAdapter.getActiveWindow(signal).catch(() => null);
          if (!front || front.pid === process.pid || !`${front.title} ${front.appName}`.toLowerCase().includes(needle.toLowerCase())) {
            await this.nativeUiAdapter.focusWindow(needle, signal).catch(() => null);
          }
        }
        return opened;
      }
      if (tool === "browser_snapshot") {
        return seen(browser.snapshot());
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
      if (tool === "browser_form_read") {
        return seen(browser.readForm());
      }
      if (tool === "browser_form_fill") {
        const entries = Array.isArray(input.payload.fields) ? input.payload.fields : [];
        const valid = entries.filter(
          (e): e is PageFormFillEntry =>
            typeof e === "object" && e !== null &&
            ["string", "number"].includes(typeof e.field) &&
            ["string", "number", "boolean"].includes(typeof e.value),
        );
        if (valid.length === 0 || valid.length !== entries.length) {
          throw new Error('Pass fields as [{ "field": number or label, "value": text }].');
        }
        return browser.fillForm(valid, signal);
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
      if (tool === "browser_save_image") {
        return browser.saveImage(input.payload.target === undefined ? undefined : String(input.payload.target), downloadsFolder());
      }
      if (tool === "browser_read_page") {
        return seen(browser.readPage());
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
      const front = await this.nativeUiAdapter.getActiveWindow(options?.signal).catch(() => null);
      if ((await this.leaveOwnWindow(front, options, expectedWindow))?.pid === process.pid) {
        throw await this.ownWindowInFront(options?.signal);
      }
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
      const isPassword = isPasswordFieldDescriptor({ label: labelForRisk }) || isPasswordFieldDescriptor({ label: target });
      const sendsEnter = Boolean(input.payload.pressEnter) || textPressesKeys(String(input.payload.text ?? ""));
      const visionMeta = { label: labelForRisk, texts: [target], isPassword };
      const targetEval =
        tool === "screen_vision_click"
          ? evaluateClickRisk(visionMeta, this.guardrails)
          : (evaluateBrowserTargetRisk(visionMeta, this.guardrails) ??
            (sendsEnter ? evaluateEnterRisk(labelForRisk, this.guardrails) : null));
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

      const avail = await this.nativeUiAdapter.isAvailable(options?.signal);
      const execPoint = analysis.suggestedPhysicalPoint ?? analysis.suggestedPoint;
      let inputExecuted = false;
      let inputNote: string | undefined;

      if (avail.available && execPoint) {
        this.assertNotAborted(options);
        if (tool === "screen_vision_click") {
          await this.nativeUiAdapter.clickPoint(execPoint.x, execPoint.y, {
            signal: options?.signal,
          });
          inputExecuted = true;
        } else {
          await this.nativeUiAdapter.typeText(String(input.payload.text ?? ""), {
            point: execPoint,
            pressEnter: Boolean(input.payload.pressEnter),
            signal: options?.signal,
          });
          inputExecuted = true;
        }
      } else {
        inputNote =
          avail.reason ??
          `Native input execution is not available on ${this.platform} yet; returned mapped coordinates only.`;
      }

      return {
        ...analysis,
        tool,
        target: labelForRisk,
        inputExecuted,
        ...(inputNote ? { inputNote } : {}),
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

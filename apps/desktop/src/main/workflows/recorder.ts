import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  BrowserRecording,
  BrowserSnapshotElement,
  ProposedAction,
  RecordedBrowserStep,
  RecordedElementLocator,
  RecordingStatusSnapshot,
  ReplayResult,
} from "../../shared/types";
import { checkSensitiveUrl, type CdpBrowserEngine } from "../browser/cdpEngine";
import { checkSensitiveMemoryContent } from "../memory/localMemory";
import type { NativeOsEngine } from "../os/engine";

const SENSITIVE_FIELD_RE =
  /(?:password|passwd|passcode|pin|cvv|cvc|card|credit|debit|otp|2fa|mfa|token|secret|iban|ssn|парол|карт|код\s*подтвержд)/iu;

const PARAM_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractParametersFromSteps(steps: RecordedBrowserStep[]): string[] {
  const params = new Set<string>();
  for (const s of steps) {
    for (const field of [s.url, s.text]) {
      if (!field) continue;
      let m: RegExpExecArray | null;
      PARAM_RE.lastIndex = 0;
      while ((m = PARAM_RE.exec(field)) !== null) {
        params.add(m[1]);
      }
    }
  }
  return Array.from(params);
}

export function substituteParams(
  template: string | undefined,
  params: Record<string, string>,
): string {
  if (!template) return "";
  return template.replace(PARAM_RE, (_full, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? params[name] : `{{${name}}}`,
  );
}

export function isSensitiveRecordedField(input: {
  url?: string;
  locator?: RecordedElementLocator;
  text?: string;
}): { sensitive: boolean; reason?: string } {
  if (input.url && checkSensitiveUrl(input.url).blocked) {
    return {
      sensitive: true,
      reason: "Blocked: cannot record steps on sensitive pages (login, bank, payment, or wallet).",
    };
  }
  if (input.locator) {
    if (input.locator.isPassword || input.locator.type?.toLowerCase() === "password") {
      return {
        sensitive: true,
        reason: "Blocked: never record values from password fields.",
      };
    }
    const meta = `${input.locator.label ?? ""} ${input.locator.selector ?? ""} ${input.locator.role ?? ""}`;
    if (SENSITIVE_FIELD_RE.test(meta)) {
      return {
        sensitive: true,
        reason: "Blocked: never record values from sensitive fields (password, card, OTP, or secret).",
      };
    }
  }
  if (input.text) {
    const check = checkSensitiveMemoryContent(input.text, input.url);
    if (check.sensitive) {
      return {
        sensitive: true,
        reason: check.reason ?? "Blocked: sensitive value cannot be recorded.",
      };
    }
  }
  return { sensitive: false };
}

/**
 * Resolves a recorded element locator against a live browser snapshot using stable
 * semantic attributes (exact role+label -> exact label -> selector -> fuzzy label)
 * rather than brittle numeric element indices.
 */
export function matchStableElement(
  locator: RecordedElementLocator,
  elements: BrowserSnapshotElement[],
): BrowserSnapshotElement | null {
  const norm = (s?: string) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const wantLabel = norm(locator.label);
  const wantRole = norm(locator.role);
  const wantTag = norm(locator.tag);
  const wantSel = (locator.selector ?? "").trim();

  // 1. Exact role + exact label
  if (wantLabel && wantRole) {
    const exactRoleLabel = elements.find(
      (e) => norm(e.role) === wantRole && norm(e.label) === wantLabel,
    );
    if (exactRoleLabel) return exactRoleLabel;
  }

  // 2. Exact label + tag
  if (wantLabel && wantTag) {
    const exactTagLabel = elements.find(
      (e) => norm(e.tag) === wantTag && norm(e.label) === wantLabel,
    );
    if (exactTagLabel) return exactTagLabel;
  }

  // 3. Exact label
  if (wantLabel) {
    const exactLabel = elements.find((e) => norm(e.label) === wantLabel);
    if (exactLabel) return exactLabel;
  }

  // 4. Exact selector
  if (wantSel) {
    const exactSel = elements.find((e) => e.selector === wantSel);
    if (exactSel) return exactSel;
  }

  // 5. Substring label match with same role or tag
  if (wantLabel.length >= 3) {
    const fuzzy = elements.find((e) => {
      const elLabel = norm(e.label);
      const textMatch = elLabel.includes(wantLabel) || wantLabel.includes(elLabel);
      if (!textMatch) return false;
      if (wantRole && norm(e.role) === wantRole) return true;
      if (wantTag && norm(e.tag) === wantTag) return true;
      return false;
    });
    if (fuzzy) return fuzzy;
  }

  return null;
}

interface PersistedRecordingsFile {
  version: 1;
  recordings: BrowserRecording[];
}

export interface ReplayPauseState {
  recordingId: string;
  params: Record<string, string>;
  nextStepIndex: number;
  pendingAction: ProposedAction;
}

export class BrowserRecorderStore {
  private readonly filePath: string;
  private recordings: BrowserRecording[] = [];
  private isRecording = false;
  private activeSteps: RecordedBrowserStep[] = [];
  private startedAt: number | null = null;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.load();
  }

  public getStatus(): RecordingStatusSnapshot {
    return {
      isRecording: this.isRecording,
      activeStepCount: this.activeSteps.length,
      startedAt: this.startedAt,
      recordings: this.recordings.map((r) => ({ ...r, steps: [...r.steps] })),
    };
  }

  public listRecordings(): BrowserRecording[] {
    return this.recordings.map((r) => ({ ...r, steps: [...r.steps] }));
  }

  public getRecording(id: string): BrowserRecording | undefined {
    const found = this.recordings.find((r) => r.id === id);
    return found ? { ...found, steps: [...found.steps] } : undefined;
  }

  public startRecording(): RecordingStatusSnapshot {
    this.isRecording = true;
    this.activeSteps = [];
    this.startedAt = Date.now();
    return this.getStatus();
  }

  public cancelRecording(): RecordingStatusSnapshot {
    this.isRecording = false;
    this.activeSteps = [];
    this.startedAt = null;
    return this.getStatus();
  }

  /**
   * Records a single browser step while recording is active.
   * Refuses to record values from sensitive fields or sensitive URLs.
   */
  public recordStep(
    step: Omit<RecordedBrowserStep, "id" | "recordedAt">,
    currentUrl?: string,
  ): { recorded: boolean; step?: RecordedBrowserStep; blockedReason?: string } {
    if (!this.isRecording) {
      return { recorded: false, blockedReason: "Not currently recording." };
    }

    const check = isSensitiveRecordedField({
      url: step.url ?? currentUrl,
      locator: step.locator,
      text: step.action === "type" ? step.text : undefined,
    });
    if (check.sensitive) {
      return { recorded: false, blockedReason: check.reason };
    }

    const fullStep: RecordedBrowserStep = {
      ...step,
      id: `step_${crypto.randomBytes(4).toString("hex")}`,
      recordedAt: Date.now(),
    };
    this.activeSteps.push(fullStep);
    return { recorded: true, step: fullStep };
  }

  public stopAndSave(name: string, description?: string): { ok: boolean; recording?: BrowserRecording; error?: string } {
    const trimmedName = name.trim().slice(0, 100);
    if (!trimmedName) {
      return { ok: false, error: "Recording name is required." };
    }
    if (this.activeSteps.length === 0) {
      this.isRecording = false;
      this.startedAt = null;
      return { ok: false, error: "No steps were recorded." };
    }
    const now = Date.now();
    const recording: BrowserRecording = {
      id: `rec_${crypto.randomBytes(6).toString("hex")}`,
      name: trimmedName,
      description: description?.trim() || undefined,
      parameters: extractParametersFromSteps(this.activeSteps),
      steps: [...this.activeSteps],
      createdAt: now,
      updatedAt: now,
    };
    this.recordings.unshift(recording);
    this.isRecording = false;
    this.activeSteps = [];
    this.startedAt = null;
    this.save();
    return { ok: true, recording };
  }

  /**
   * Saves a pre-built recording (e.g. from Settings or tests), validating every step
   * against the sensitive-field filter first.
   */
  public saveRecording(input: {
    name: string;
    description?: string;
    steps: Array<Omit<RecordedBrowserStep, "id" | "recordedAt">>;
  }): { ok: boolean; recording?: BrowserRecording; error?: string } {
    const trimmedName = input.name.trim().slice(0, 100);
    if (!trimmedName) return { ok: false, error: "Recording name is required." };
    if (!input.steps.length) return { ok: false, error: "At least one step is required." };

    const validatedSteps: RecordedBrowserStep[] = [];
    for (const s of input.steps) {
      const check = isSensitiveRecordedField({
        url: s.url,
        locator: s.locator,
        text: s.action === "type" ? s.text : undefined,
      });
      if (check.sensitive) {
        return { ok: false, error: check.reason ?? "Recording contains sensitive field values." };
      }
      validatedSteps.push({
        ...s,
        id: `step_${crypto.randomBytes(4).toString("hex")}`,
        recordedAt: Date.now(),
      });
    }

    const now = Date.now();
    const recording: BrowserRecording = {
      id: `rec_${crypto.randomBytes(6).toString("hex")}`,
      name: trimmedName,
      description: input.description?.trim() || undefined,
      parameters: extractParametersFromSteps(validatedSteps),
      steps: validatedSteps,
      createdAt: now,
      updatedAt: now,
    };
    this.recordings.unshift(recording);
    this.save();
    return { ok: true, recording };
  }

  public deleteRecording(id: string): { ok: boolean; deleted: boolean } {
    const before = this.recordings.length;
    this.recordings = this.recordings.filter((r) => r.id !== id);
    const deleted = this.recordings.length !== before;
    if (deleted) this.save();
    return { ok: true, deleted };
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as Partial<PersistedRecordingsFile>;
      if (Array.isArray(raw.recordings)) {
        this.recordings = raw.recordings;
      }
    } catch {
      this.recordings = [];
    }
  }

  private save(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      try { fs.chmodSync(dir, 0o700); } catch { /* ignore */ }
    }
    const tmpPath = `${this.filePath}.tmp.${process.pid}`;
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({ version: 1, recordings: this.recordings }, null, 2),
      { encoding: "utf8", mode: 0o600 },
    );
    fs.renameSync(tmpPath, this.filePath);
    if (process.platform !== "win32") {
      try { fs.chmodSync(this.filePath, 0o600); } catch { /* ignore */ }
    }
  }
}

export async function replayBrowserRecording(options: {
  recording: BrowserRecording;
  params?: Record<string, string>;
  startIndex?: number;
  approvedCurrentStep?: boolean;
  engine: NativeOsEngine;
  browserEngine: CdpBrowserEngine;
  isAborted?: () => boolean;
}): Promise<ReplayResult> {
  const params = options.params ?? {};
  const startIndex = options.startIndex ?? 0;
  let completedSteps = startIndex;

  for (let i = startIndex; i < options.recording.steps.length; i++) {
    if (options.isAborted?.()) {
      return {
        status: "aborted",
        recordingId: options.recording.id,
        completedSteps,
        totalSteps: options.recording.steps.length,
        error: "Stopped by emergency stop.",
      };
    }

    const step = options.recording.steps[i];
    const approved = i === startIndex && Boolean(options.approvedCurrentStep);

    let tool = "";
    let payload: Record<string, unknown> = {};
    let targetLabel = step.locator?.label || step.locator?.selector || step.url || step.action;

    if (step.action === "navigate") {
      tool = "browser_navigate";
      const url = substituteParams(step.url, params);
      payload = { url };
      targetLabel = url;
    } else if (step.action === "scroll") {
      tool = "browser_scroll";
      payload = { direction: step.direction ?? "down", amount: step.amount };
      targetLabel = step.direction ?? "down";
    } else if (step.action === "click" || step.action === "type") {
      tool = step.action === "click" ? "browser_click" : "browser_type";
      let resolvedTarget: string | number = step.locator?.selector || step.locator?.label || "";

      // Resolve via live snapshot using stable element matching
      if (step.locator) {
        try {
          const snap = await options.browserEngine.snapshot();
          const matched = matchStableElement(step.locator, snap.elements);
          if (matched) {
            resolvedTarget = matched.selector || matched.id;
            targetLabel = matched.label || matched.selector;
          }
        } catch {
          // Fall back to stored selector if snapshot is unavailable
        }
      }

      if (step.action === "click") {
        payload = { target: resolvedTarget };
      } else {
        const text = substituteParams(step.text, params);
        payload = {
          target: resolvedTarget,
          text,
          pressEnter: Boolean(step.pressEnter),
        };
      }
    } else {
      continue;
    }

    const res = await options.engine.dispatch(
      {
        id: `replay_${options.recording.id}_${i}_${Date.now()}`,
        tool,
        title: `Replay: ${step.action} ${targetLabel}`,
        target: targetLabel,
        summary: `Step ${i + 1}/${options.recording.steps.length} of "${options.recording.name}"`,
        payload,
      },
      {
        approvedByUser: approved,
        isAborted: options.isAborted,
      },
    );

    if (res.status === "needs_confirm" && res.proposedAction) {
      return {
        status: "needs_confirm",
        recordingId: options.recording.id,
        completedSteps,
        totalSteps: options.recording.steps.length,
        nextStepIndex: i,
        pendingAction: res.proposedAction,
      };
    }

    if (res.status === "blocked" || res.status === "error") {
      return {
        status: res.status === "blocked" ? "blocked" : "error",
        recordingId: options.recording.id,
        completedSteps,
        totalSteps: options.recording.steps.length,
        error: res.error ?? `Step ${i + 1} failed.`,
      };
    }

    completedSteps = i + 1;
  }

  return {
    status: "completed",
    recordingId: options.recording.id,
    completedSteps,
    totalSteps: options.recording.steps.length,
  };
}

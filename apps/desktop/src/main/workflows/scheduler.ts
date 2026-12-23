import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NewMail } from "../mail/imap";
import type {
  ScheduleItem,
  ScheduleRunRecord,
  ScheduleSnapshot,
  ScheduleTarget,
  ScheduleTrigger,
} from "../../shared/types";

export interface ScheduleExecutionOutcome {
  status: "completed" | "waiting_confirm" | "blocked" | "error";
  summary: string;
}

export type ScheduleExecutor = (
  item: ScheduleItem,
  mail?: NewMail,
) => Promise<ScheduleExecutionOutcome>;

export function computeNextRunAt(
  trigger: ScheduleTrigger,
  fromMs: number,
): number | null {
  if (trigger.kind === "interval") {
    const intervalMs = Math.max(1000, Math.round(trigger.intervalMs));
    return fromMs + intervalMs;
  }

  if (trigger.kind === "once") {
    return trigger.runAt > fromMs ? trigger.runAt : null;
  }

  if (trigger.kind === "daily") {
    const match = /^(\d{1,2}):(\d{2})$/.exec(trigger.timeOfDay.trim());
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    const d = new Date(fromMs);
    d.setHours(hours, minutes, 0, 0);
    if (d.getTime() <= fromMs) {
      d.setDate(d.getDate() + 1);
    }
    return d.getTime();
  }

  return null;
}

interface PersistedSchedulesFile {
  version: 1;
  schedules: ScheduleItem[];
  history: ScheduleRunRecord[];
}

export class ScheduleManager {
  private readonly filePath: string;
  private readonly executor: ScheduleExecutor;
  private readonly now: () => number;
  private readonly missedGraceMs: number;
  private readonly maxHistory: number;
  private schedules: ScheduleItem[] = [];
  private history: ScheduleRunRecord[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private runningIds = new Set<string>();

  constructor(options: {
    filePath: string;
    executor: ScheduleExecutor;
    now?: () => number;
    missedGraceMs?: number;
    maxHistory?: number;
  }) {
    this.filePath = options.filePath;
    this.executor = options.executor;
    this.now = options.now ?? (() => Date.now());
    this.missedGraceMs = options.missedGraceMs ?? 60_000;
    this.maxHistory = options.maxHistory ?? 100;
    this.load();
    this.reconcileMissedRuns();
  }

  public start(tickMs = 1000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, tickMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public getSnapshot(): ScheduleSnapshot {
    return {
      schedules: this.schedules.map((s) => ({ ...s })),
      history: this.history.map((h) => ({ ...h })),
    };
  }

  public createSchedule(input: {
    name: string;
    target: ScheduleTarget;
    trigger: ScheduleTrigger;
    paused?: boolean;
  }): { ok: boolean; schedule?: ScheduleItem; error?: string } {
    const name = input.name.trim().slice(0, 100);
    if (!name) return { ok: false, error: "Schedule name is required." };
    if (input.target.kind === "command" && !input.target.command.trim()) {
      return { ok: false, error: "Command text is required." };
    }
    if (input.target.kind === "recording" && !input.target.recordingId.trim()) {
      return { ok: false, error: "Recording ID is required." };
    }

    const nowMs = this.now();
    const nextRunAt = input.paused ? null : computeNextRunAt(input.trigger, nowMs);
    if (input.trigger.kind === "mail" && input.target.kind !== "command") {
      return { ok: false, error: "New mail can only start a command, not a recording." };
    }
    if (!input.paused && nextRunAt === null && input.trigger.kind !== "mail") {
      return { ok: false, error: "Schedule time must be in the future or a valid HH:MM / interval." };
    }

    const schedule: ScheduleItem = {
      id: `sched_${crypto.randomBytes(6).toString("hex")}`,
      name,
      target: input.target,
      trigger: input.trigger,
      paused: Boolean(input.paused),
      nextRunAt,
      lastRunAt: null,
      lastStatus: null,
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    this.schedules.unshift(schedule);
    this.save();
    return { ok: true, schedule };
  }

  public setPaused(id: string, paused: boolean): { ok: boolean; schedule?: ScheduleItem; error?: string } {
    const idx = this.schedules.findIndex((s) => s.id === id);
    if (idx === -1) return { ok: false, error: "Schedule not found." };

    const nowMs = this.now();
    const item = this.schedules[idx];
    const nextRunAt = paused ? null : computeNextRunAt(item.trigger, nowMs);
    this.schedules[idx] = {
      ...item,
      paused,
      nextRunAt,
      updatedAt: nowMs,
    };
    this.save();
    return { ok: true, schedule: { ...this.schedules[idx] } };
  }

  public deleteSchedule(id: string): { ok: boolean; deleted: boolean } {
    const before = this.schedules.length;
    this.schedules = this.schedules.filter((s) => s.id !== id);
    const deleted = this.schedules.length !== before;
    if (deleted) this.save();
    return { ok: true, deleted };
  }

  /**
   * Detects any active schedule whose scheduled time passed by more than missedGraceMs
   * while the app was closed or asleep. Records a "missed" history entry and advances
   * nextRunAt to the next future slot without firing a stale backlog.
   */
  public reconcileMissedRuns(): ScheduleRunRecord[] {
    const nowMs = this.now();
    const missed: ScheduleRunRecord[] = [];
    let changed = false;

    for (let i = 0; i < this.schedules.length; i++) {
      const s = this.schedules[i];
      if (s.paused || s.nextRunAt === null) continue;
      if (nowMs - s.nextRunAt > this.missedGraceMs) {
        const rec: ScheduleRunRecord = {
          id: `run_${crypto.randomBytes(5).toString("hex")}`,
          scheduleId: s.id,
          scheduleName: s.name,
          scheduledFor: s.nextRunAt,
          executedAt: nowMs,
          status: "missed",
          summary: "Missed scheduled run while app was closed or asleep; skipped instead of running late.",
        };
        missed.push(rec);
        this.pushHistory(rec);

        const next =
          s.trigger.kind === "once"
            ? null
            : computeNextRunAt(s.trigger, nowMs);
        this.schedules[i] = {
          ...s,
          paused: s.trigger.kind === "once" ? true : s.paused,
          nextRunAt: next,
          lastStatus: "missed",
          updatedAt: nowMs,
        };
        changed = true;
      }
    }

    if (changed) this.save();
    return missed;
  }

  public async tick(): Promise<ScheduleRunRecord[]> {
    const missed = this.reconcileMissedRuns();
    const nowMs = this.now();
    const executed: ScheduleRunRecord[] = [...missed];

    for (const s of [...this.schedules]) {
      if (s.paused || s.nextRunAt === null) continue;
      if (s.nextRunAt <= nowMs && !this.runningIds.has(s.id)) {
        const record = await this.executeSchedule(s, s.nextRunAt);
        executed.push(record);
      }
    }

    return executed;
  }

  public async runNow(id: string): Promise<ScheduleRunRecord | null> {
    const item = this.schedules.find((s) => s.id === id);
    if (!item || this.runningIds.has(item.id)) return null;
    return this.executeSchedule(item, this.now());
  }

  public hasMailTask(): boolean {
    return this.schedules.some((s) => !s.paused && s.trigger.kind === "mail");
  }

  /** Every active task whose sender and subject fit the letter. */
  public tasksFor(mail: NewMail): ScheduleItem[] {
    const has = (text: string, words?: string) => !words?.trim() || text.toLowerCase().includes(words.trim().toLowerCase());
    return this.schedules.filter(
      (s) => !s.paused && s.trigger.kind === "mail" && has(mail.from, s.trigger.from) && has(mail.subject, s.trigger.subject),
    );
  }

  public async runForMail(id: string, mail: NewMail): Promise<ScheduleRunRecord | null> {
    const item = this.schedules.find((s) => s.id === id);
    // Paused or deleted while the letter was waiting its turn.
    if (!item || item.paused || this.runningIds.has(id)) return null;
    return this.executeSchedule(item, this.now(), mail);
  }

  private async executeSchedule(
    item: ScheduleItem,
    scheduledFor: number,
    mail?: NewMail,
  ): Promise<ScheduleRunRecord> {
    this.runningIds.add(item.id);
    const startedAt = this.now();

    // Advance nextRunAt immediately so overlapping ticks never double-fire
    const idx = this.schedules.findIndex((s) => s.id === item.id);
    if (idx !== -1) {
      const next =
        item.trigger.kind === "once"
          ? null
          : computeNextRunAt(item.trigger, startedAt);
      this.schedules[idx] = {
        ...this.schedules[idx],
        paused: item.trigger.kind === "once" ? true : this.schedules[idx].paused,
        nextRunAt: next,
        lastRunAt: startedAt,
        updatedAt: startedAt,
      };
      this.save();
    }

    let outcome: ScheduleExecutionOutcome;
    try {
      outcome = await this.executor(item, mail);
    } catch (err) {
      outcome = {
        status: "error",
        summary: err instanceof Error ? err.message : String(err),
      };
    } finally {
      this.runningIds.delete(item.id);
    }

    const record: ScheduleRunRecord = {
      id: `run_${crypto.randomBytes(5).toString("hex")}`,
      scheduleId: item.id,
      scheduleName: item.name,
      scheduledFor,
      executedAt: startedAt,
      status: outcome.status,
      summary: outcome.summary,
    };

    this.pushHistory(record);
    const postIdx = this.schedules.findIndex((s) => s.id === item.id);
    if (postIdx !== -1) {
      this.schedules[postIdx] = {
        ...this.schedules[postIdx],
        lastStatus: outcome.status,
        updatedAt: this.now(),
      };
    }
    this.save();
    return record;
  }

  private pushHistory(rec: ScheduleRunRecord): void {
    this.history.unshift(rec);
    if (this.history.length > this.maxHistory) {
      this.history = this.history.slice(0, this.maxHistory);
    }
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as Partial<PersistedSchedulesFile>;
      if (Array.isArray(raw.schedules)) this.schedules = raw.schedules;
      if (Array.isArray(raw.history)) this.history = raw.history;
    } catch {
      this.schedules = [];
      this.history = [];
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
      JSON.stringify({ version: 1, schedules: this.schedules, history: this.history }, null, 2),
      { encoding: "utf8", mode: 0o600 },
    );
    fs.renameSync(tmpPath, this.filePath);
    if (process.platform !== "win32") {
      try { fs.chmodSync(this.filePath, 0o600); } catch { /* ignore */ }
    }
  }
}

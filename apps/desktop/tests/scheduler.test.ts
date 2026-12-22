import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ScheduleManager } from "../src/main/workflows/scheduler";

function makeTempPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-sched-test-"));
  return path.join(dir, "schedules.json");
}

describe("ScheduleManager", () => {
  it("runs interval schedules while app is open, supports pause/resume/delete, and records history", async () => {
    let clock = 1_700_000_000_000;
    const executor = vi.fn(async () => ({
      status: "completed" as const,
      summary: "Reloaded dashboard.",
    }));

    const mgr = new ScheduleManager({
      filePath: makeTempPath(),
      executor,
      now: () => clock,
      missedGraceMs: 60_000,
    });

    const created = mgr.createSchedule({
      name: "Refresh every 10s",
      target: { kind: "command", command: "reload" },
      trigger: { kind: "interval", intervalMs: 10_000 },
    });
    expect(created.ok).toBe(true);
    expect(created.schedule?.nextRunAt).toBe(clock + 10_000);

    // Before due time -> nothing runs
    clock += 5_000;
    expect(await mgr.tick()).toHaveLength(0);

    // At due time -> runs once and schedules next slot
    clock += 5_000;
    const ran = await mgr.tick();
    expect(ran).toHaveLength(1);
    expect(ran[0].status).toBe("completed");
    expect(executor).toHaveBeenCalledTimes(1);

    // Pause prevents next run
    mgr.setPaused(created.schedule!.id, true);
    clock += 15_000;
    expect(await mgr.tick()).toHaveLength(0);
    expect(executor).toHaveBeenCalledTimes(1);

    // Resume schedules from now
    mgr.setPaused(created.schedule!.id, false);
    clock += 10_000;
    await mgr.tick();
    expect(executor).toHaveBeenCalledTimes(2);

    // Delete removes schedule
    expect(mgr.deleteSchedule(created.schedule!.id).deleted).toBe(true);
    expect(mgr.getSnapshot().schedules).toHaveLength(0);
    expect(mgr.getSnapshot().history).toHaveLength(2);
  });

  it("handles missed runs cleanly without firing stale backlog when app restarts late", async () => {
    const filePath = makeTempPath();
    let clock = 1_700_000_000_000;
    const executor = vi.fn(async () => ({
      status: "completed" as const,
      summary: "Done",
    }));

    const mgr1 = new ScheduleManager({
      filePath,
      executor,
      now: () => clock,
      missedGraceMs: 60_000,
    });
    mgr1.createSchedule({
      name: "Hourly check",
      target: { kind: "command", command: "reload" },
      trigger: { kind: "interval", intervalMs: 300_000 },
    });

    // Simulate app closed for 2 hours, then reopened
    clock += 2 * 3600_000;
    const mgr2 = new ScheduleManager({
      filePath,
      executor,
      now: () => clock,
      missedGraceMs: 60_000,
    });

    // Executor must NOT have fired for the missed run
    expect(executor).not.toHaveBeenCalled();
    const snap = mgr2.getSnapshot();
    expect(snap.history).toHaveLength(1);
    expect(snap.history[0].status).toBe("missed");
    expect(snap.schedules[0].nextRunAt).toBe(clock + 300_000);
  });

  it("records waiting_confirm when a scheduled run hits a risky step and never auto-approves", async () => {
    let clock = 1_700_000_000_000;
    const executor = vi.fn(async () => ({
      status: "waiting_confirm" as const,
      summary: "Paused — waiting for human confirmation before sending.",
    }));

    const mgr = new ScheduleManager({
      filePath: makeTempPath(),
      executor,
      now: () => clock,
    });
    const created = mgr.createSchedule({
      name: "Send report",
      target: { kind: "recording", recordingId: "rec_1" },
      trigger: { kind: "interval", intervalMs: 5_000 },
    });
    clock += 5_000;
    const ran = await mgr.tick();
    expect(ran[0].status).toBe("waiting_confirm");
    expect(mgr.getSnapshot().schedules[0].lastStatus).toBe("waiting_confirm");
  });
});

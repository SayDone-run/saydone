import React, { useEffect, useState } from "react";
import { Clock, Pause, Play, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { AppSettings, BrowserRecording, ScheduleSnapshot } from "../../shared/types";
import { MailTasks } from "./MailTasks";
import { FeedbackBanner, PillButton, SurfaceCard } from "./ui";

interface SchedulesPanelProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onSettingsChanged: () => void;
}

export const SchedulesPanel: React.FC<SchedulesPanelProps> = ({ settings, onUpdate, onSettingsChanged }) => {
  const mailOn = Boolean(settings.mail?.enabled);
  const [snap, setSnap] = useState<ScheduleSnapshot>({ schedules: [], history: [] });
  const [recordings, setRecordings] = useState<BrowserRecording[]>([]);
  const [name, setName] = useState("");
  const [targetKind, setTargetKind] = useState<"command" | "recording">("command");
  const [command, setCommand] = useState("");
  const [recordingId, setRecordingId] = useState("");
  const [triggerKind, setTriggerKind] = useState<"interval" | "daily" | "mail">("interval");
  const [mailFrom, setMailFrom] = useState("");
  const [mailSubject, setMailSubject] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState("15");
  const [timeOfDay, setTimeOfDay] = useState("09:00");
  const [feedback, setFeedback] = useState<string | null>(null);

  const refresh = async () => {
    const [s, r] = await Promise.all([
      window.saydone?.getSchedules?.(),
      window.saydone?.getRecordings?.(),
    ]);
    if (s) setSnap(s);
    if (r) setRecordings(r.recordings);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleCreate = async () => {
    setFeedback(null);
    const target =
      targetKind === "command"
        ? { kind: "command" as const, command: command.trim() }
        : { kind: "recording" as const, recordingId };
    const trigger =
      triggerKind === "interval"
        ? { kind: "interval" as const, intervalMs: Math.max(1, Number(intervalMinutes) || 15) * 60_000 }
        : triggerKind === "mail"
          ? { kind: "mail" as const, from: mailFrom.trim() || undefined, subject: mailSubject.trim() || undefined }
          : { kind: "daily" as const, timeOfDay };

    const res = await window.saydone?.createSchedule?.({
      name: name.trim() || (targetKind === "command" ? command.trim().slice(0, 40) : "Scheduled replay"),
      target,
      trigger,
    });
    if (res && !res.ok) {
      setFeedback(res.error ?? "Could not create schedule.");
      return;
    }
    setName("");
    setCommand("");
    await refresh();
  };

  const handleTogglePause = async (id: string, paused: boolean) => {
    await window.saydone?.setSchedulePaused?.(id, paused);
    await refresh();
  };

  const handleDelete = async (id: string) => {
    await window.saydone?.deleteSchedule?.(id);
    await refresh();
  };

  return (
    <div className="sd-grid-2">
      <MailTasks settings={settings} onUpdate={onUpdate} onChanged={onSettingsChanged} />
      <SurfaceCard
        title={<><Clock size={16} strokeWidth={1.6} /> New schedule</>}
        subtitle="Runs while SayDone is open. Missed runs are logged and skipped instead of piling up."
      >
        <div className="sd-field-row">
          <div className="sd-field">
            <label htmlFor="sd-sched-name">Schedule name</label>
            <input
              id="sd-sched-name"
              className="sd-input"
              type="text"
              placeholder="e.g. Morning check"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="sd-field">
            <label htmlFor="sd-sched-kind">Action type</label>
            <select
              id="sd-sched-kind"
              className="sd-select"
              value={targetKind}
              onChange={(e) => setTargetKind(e.target.value as "command" | "recording")}
            >
              <option value="command">Command</option>
              <option value="recording">Recording</option>
            </select>
          </div>
        </div>

        <div className="sd-field">
          <label htmlFor="sd-sched-target">
            {targetKind === "command" ? "Command to run" : "Saved recording"}
          </label>
          {targetKind === "command" ? (
            <input
              id="sd-sched-target"
              className="sd-input"
              type="text"
              placeholder="e.g. Check inbox and summarize unread"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
            />
          ) : (
            <select
              id="sd-sched-target"
              className="sd-select"
              value={recordingId}
              onChange={(e) => setRecordingId(e.target.value)}
            >
              <option value="">Select recording...</option>
              {recordings.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          )}
        </div>

        <div className="sd-field-row">
          <div className="sd-field">
            <label htmlFor="sd-sched-trigger">Frequency</label>
            <select
              id="sd-sched-trigger"
              className="sd-select"
              value={triggerKind}
              onChange={(e) => setTriggerKind(e.target.value as "interval" | "daily" | "mail")}
            >
              <option value="interval">Every N minutes</option>
              <option value="daily">Daily at time</option>
              {mailOn && <option value="mail">When a letter arrives</option>}
            </select>
          </div>
          <div className="sd-field">
            <label htmlFor="sd-sched-val">
              {triggerKind === "interval" ? "Minutes" : triggerKind === "mail" ? "Sender has (optional)" : "Time of day"}
            </label>
            {triggerKind === "mail" ? (
              <input
                id="sd-sched-val"
                className="sd-input"
                type="text"
                placeholder="e.g. invoices@supplier.com"
                value={mailFrom}
                onChange={(e) => setMailFrom(e.target.value)}
              />
            ) : triggerKind === "interval" ? (
              <input
                id="sd-sched-val"
                className="sd-input"
                type="number"
                min={1}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(e.target.value)}
              />
            ) : (
              <input
                id="sd-sched-val"
                className="sd-input"
                type="time"
                value={timeOfDay}
                onChange={(e) => setTimeOfDay(e.target.value)}
              />
            )}
          </div>
        </div>

        {triggerKind === "mail" && (
          <div className="sd-field">
            <label htmlFor="sd-sched-subject">Subject has (optional)</label>
            <input
              id="sd-sched-subject"
              className="sd-input"
              type="text"
              placeholder="e.g. invoice"
              value={mailSubject}
              onChange={(e) => setMailSubject(e.target.value)}
            />
          </div>
        )}

        <div className="ext-form-actions">
          <PillButton variant="primary" onClick={() => void handleCreate()}>
            <Plus size={14} strokeWidth={1.6} /> Add schedule
          </PillButton>
        </div>

        {feedback && <FeedbackBanner message={feedback} />}

        <div className="sd-note">
          <ShieldCheck size={14} strokeWidth={1.6} />
          <span>Risky steps (send, delete, pay) still pause and wait for your confirmation.</span>
        </div>
      </SurfaceCard>

      <SurfaceCard
        title="Active schedules"
        meta={snap.schedules.length + " configured"}
      >
        {snap.schedules.length === 0 ? (
          <div className="sd-empty">No schedules configured yet.</div>
        ) : (
          <div className="sd-list">
            {snap.schedules.map((s) => (
              <div key={s.id} className="sd-row">
                <div className="sd-row-main">
                  <span className="sd-row-title">
                    {s.name}
                    <span className="sd-card-meta">{s.paused ? "Paused" : "Active"}</span>
                  </span>
                  <span className="sd-row-desc">
                    {s.paused ? "Paused" : s.trigger.kind === "mail" ? (mailOn ? "When a letter arrives" : "Waits: mail tasks are switched off") : s.nextRunAt ? "Next: " + new Date(s.nextRunAt).toLocaleTimeString() : "Paused"}
                    {s.lastStatus ? " · Last: " + s.lastStatus.replace("_", " ") : ""}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title={s.paused ? "Resume" : "Pause"}
                    aria-label={s.paused ? "Resume schedule" : "Pause schedule"}
                    onClick={() => void handleTogglePause(s.id, !s.paused)}
                  >
                    {s.paused ? <Play size={13} strokeWidth={1.6} /> : <Pause size={13} strokeWidth={1.6} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Delete"
                    aria-label="Delete schedule"
                    onClick={() => void handleDelete(s.id)}
                  >
                    <Trash2 size={13} strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {snap.history.length > 0 && (
          <div className="sd-list" style={{ paddingTop: 8, borderTop: "1px solid var(--hairline-soft)" }}>
            <div className="provider-group-label">Recent run history</div>
            {snap.history.slice(0, 8).map((h) => (
              <div key={h.id} className="sd-row-desc">
                {new Date(h.executedAt).toLocaleTimeString()} · {h.scheduleName} · {h.status.replace("_", " ")} — {h.summary}
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};

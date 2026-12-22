import React, { useEffect, useState } from "react";
import { Pause, Play, Plus, Trash2 } from "lucide-react";
import type { BrowserRecording, ScheduleSnapshot } from "../../shared/types";

export const SchedulesPanel: React.FC = () => {
  const [snap, setSnap] = useState<ScheduleSnapshot>({ schedules: [], history: [] });
  const [recordings, setRecordings] = useState<BrowserRecording[]>([]);
  const [name, setName] = useState("");
  const [targetKind, setTargetKind] = useState<"command" | "recording">("command");
  const [command, setCommand] = useState("");
  const [recordingId, setRecordingId] = useState("");
  const [triggerKind, setTriggerKind] = useState<"interval" | "daily">("interval");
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
    <div className="settings-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 10.5, opacity: 0.65 }}>
        Runs while SayDone is open · Missed runs are logged and skipped · Risky steps wait for your confirmation
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            placeholder="Schedule name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ flex: 1, fontSize: 11.5, padding: "5px 8px", borderRadius: 6 }}
          />
          <select
            value={targetKind}
            onChange={(e) => setTargetKind(e.target.value as "command" | "recording")}
            style={{ flex: "0 0 110px", fontSize: 11.5, padding: "5px 6px", borderRadius: 6 }}
          >
            <option value="command">Command</option>
            <option value="recording">Recording</option>
          </select>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          {targetKind === "command" ? (
            <input
              type="text"
              placeholder="Command to run (e.g. reload)"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              style={{ flex: 1, fontSize: 11.5, padding: "5px 8px", borderRadius: 6 }}
            />
          ) : (
            <select
              value={recordingId}
              onChange={(e) => setRecordingId(e.target.value)}
              style={{ flex: 1, fontSize: 11.5, padding: "5px 6px", borderRadius: 6 }}
            >
              <option value="">Select recording...</option>
              {recordings.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          )}
          <select
            value={triggerKind}
            onChange={(e) => setTriggerKind(e.target.value as "interval" | "daily")}
            style={{ flex: "0 0 88px", fontSize: 11.5, padding: "5px 6px", borderRadius: 6 }}
          >
            <option value="interval">Every</option>
            <option value="daily">Daily at</option>
          </select>
          {triggerKind === "interval" ? (
            <input
              type="number"
              min={1}
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(e.target.value)}
              title="Minutes"
              style={{ width: 64, fontSize: 11.5, padding: "5px 6px", borderRadius: 6 }}
            />
          ) : (
            <input
              type="time"
              value={timeOfDay}
              onChange={(e) => setTimeOfDay(e.target.value)}
              style={{ width: 92, fontSize: 11.5, padding: "5px 6px", borderRadius: 6 }}
            />
          )}
          <button type="button" className="icon-btn" onClick={handleCreate} title="Add schedule">
            <Plus size={14} />
          </button>
        </div>
      </div>

      {feedback && <div style={{ fontSize: 11, opacity: 0.8 }}>{feedback}</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 110, overflowY: "auto" }}>
        {snap.schedules.length === 0 ? (
          <div style={{ fontSize: 11.5, opacity: 0.55 }}>No schedules configured.</div>
        ) : (
          snap.schedules.map((s) => (
            <div key={s.id} className="perm-item" style={{ justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span style={{ fontSize: 11.5, fontWeight: 500 }}>
                  {s.name} · {s.paused ? "paused" : "active"}
                </span>
                <span style={{ fontSize: 10.5, opacity: 0.65 }}>
                  {s.nextRunAt ? `Next: ${new Date(s.nextRunAt).toLocaleTimeString()}` : "Paused"}
                  {s.lastStatus ? ` · Last: ${s.lastStatus.replace("_", " ")}` : ""}
                </span>
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24 }}
                  title={s.paused ? "Resume" : "Pause"}
                  onClick={() => void handleTogglePause(s.id, !s.paused)}
                >
                  {s.paused ? <Play size={12} /> : <Pause size={12} />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24 }}
                  title="Delete"
                  onClick={() => void handleDelete(s.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {snap.history.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 80, overflowY: "auto" }}>
          <div style={{ fontSize: 10.5, opacity: 0.6 }}>Recent run history</div>
          {snap.history.slice(0, 8).map((h) => (
            <div key={h.id} style={{ fontSize: 10.5, opacity: 0.78 }}>
              {new Date(h.executedAt).toLocaleTimeString()} · {h.scheduleName} · {h.status.replace("_", " ")} — {h.summary}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

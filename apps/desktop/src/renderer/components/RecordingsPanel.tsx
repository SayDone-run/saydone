import React, { useEffect, useState } from "react";
import { Circle, Play, Square, Trash2 } from "lucide-react";
import type { RecordingStatusSnapshot } from "../../shared/types";

export const RecordingsPanel: React.FC = () => {
  const [status, setStatus] = useState<RecordingStatusSnapshot>({
    isRecording: false,
    activeStepCount: 0,
    startedAt: null,
    recordings: [],
  });
  const [recName, setRecName] = useState("");
  const [paramValues, setParamValues] = useState<Record<string, Record<string, string>>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const refresh = async () => {
    const res = await window.saydone?.getRecordings?.();
    if (res) setStatus(res);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleStart = async () => {
    setFeedback(null);
    const next = await window.saydone?.startRecording?.();
    if (next) setStatus(next);
  };

  const handleStopSave = async () => {
    setFeedback(null);
    const name = recName.trim() || `Recording ${new Date().toLocaleTimeString()}`;
    const res = await window.saydone?.stopRecording?.(name);
    if (res && !res.ok) {
      setFeedback(res.error ?? "Could not save recording.");
    } else {
      setRecName("");
    }
    await refresh();
  };

  const handleReplay = async (id: string) => {
    setFeedback("Replaying...");
    const res = await window.saydone?.replayRecording?.(id, paramValues[id] ?? {});
    if (res) {
      setFeedback(
        res.status === "completed"
          ? `Replayed ${res.completedSteps}/${res.totalSteps} step(s).`
          : res.status === "needs_confirm"
            ? "Paused — waiting for your confirmation."
            : res.error ?? `Replay ${res.status}.`,
      );
    }
  };

  const handleDelete = async (id: string) => {
    await window.saydone?.deleteRecording?.(id);
    await refresh();
  };

  return (
    <div className="settings-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="perm-item">
        <span className="perm-left" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
          <span style={{ fontWeight: 500 }}>Browser step recordings</span>
          <span style={{ fontSize: 10.5, opacity: 0.65 }}>
            {status.isRecording
              ? `Recording active · ${status.activeStepCount} step(s) captured`
              : "Sensitive fields are never recorded · Send/delete/pay always ask to confirm on replay"}
          </span>
        </span>
        {!status.isRecording ? (
          <button type="button" className="icon-btn" onClick={handleStart} title="Start recording">
            <Circle size={13} />
          </button>
        ) : (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              type="text"
              placeholder="Recording name"
              value={recName}
              onChange={(e) => setRecName(e.target.value)}
              style={{ width: 130, fontSize: 11.5, padding: "4px 6px", borderRadius: 6 }}
            />
            <button type="button" className="icon-btn" onClick={handleStopSave} title="Stop & save">
              <Square size={13} />
            </button>
          </div>
        )}
      </div>

      {feedback && <div style={{ fontSize: 11, opacity: 0.8 }}>{feedback}</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 190, overflowY: "auto" }}>
        {status.recordings.length === 0 ? (
          <div style={{ fontSize: 11.5, opacity: 0.55, padding: "8px 0" }}>
            No recordings saved yet.
          </div>
        ) : (
          status.recordings.map((rec) => (
            <div key={rec.id} className="perm-item" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 500 }}>{rec.name}</span>
                  <span style={{ fontSize: 10.5, opacity: 0.65 }}>
                    {rec.steps.length} step(s)
                    {rec.parameters.length > 0 ? ` · params: ${rec.parameters.join(", ")}` : ""}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    title="Replay"
                    onClick={() => void handleReplay(rec.id)}
                  >
                    <Play size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    title="Delete"
                    onClick={() => void handleDelete(rec.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
              {rec.parameters.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {rec.parameters.map((p) => (
                    <input
                      key={p}
                      type="text"
                      placeholder={p}
                      value={paramValues[rec.id]?.[p] ?? ""}
                      onChange={(e) =>
                        setParamValues((prev) => ({
                          ...prev,
                          [rec.id]: { ...(prev[rec.id] ?? {}), [p]: e.target.value },
                        }))
                      }
                      style={{ flex: "1 1 110px", fontSize: 11, padding: "4px 6px", borderRadius: 5 }}
                    />
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

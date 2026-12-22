import React, { useEffect, useState } from "react";
import { Circle, Play, ShieldCheck, Square, Trash2 } from "lucide-react";
import type { RecordingStatusSnapshot } from "../../shared/types";
import { FeedbackBanner, PillButton, SurfaceCard } from "./ui";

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
    const name = recName.trim() || ("Recording " + new Date().toLocaleTimeString());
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
          ? "Replayed " + res.completedSteps + "/" + res.totalSteps + " step(s)."
          : res.status === "needs_confirm"
            ? "Paused — waiting for your confirmation."
            : res.error ?? ("Replay " + res.status + "."),
      );
    }
  };

  const handleDelete = async (id: string) => {
    await window.saydone?.deleteRecording?.(id);
    await refresh();
  };

  return (
    <div className="sd-grid-2">
      <SurfaceCard
        title={<><Circle size={15} strokeWidth={1.6} /> Browser step recordings</>}
        meta={status.isRecording ? (status.activeStepCount + " step(s) captured") : "Idle"}
        subtitle="Show a browser workflow once and replay it with new values anytime."
      >
        {!status.isRecording ? (
          <div className="ext-form-actions" style={{ justifyContent: "flex-start" }}>
            <PillButton variant="primary" onClick={() => void handleStart()}>
              <Circle size={13} strokeWidth={1.6} /> Start recording
            </PillButton>
          </div>
        ) : (
          <div className="sd-list">
            <div className="sd-field">
              <label htmlFor="sd-rec-name">Recording name</label>
              <input
                id="sd-rec-name"
                className="sd-input"
                type="text"
                placeholder="e.g. Export weekly report"
                value={recName}
                onChange={(e) => setRecName(e.target.value)}
              />
            </div>
            <div className="ext-form-actions" style={{ justifyContent: "flex-start" }}>
              <PillButton variant="primary" onClick={() => void handleStopSave()}>
                <Square size={13} strokeWidth={1.6} /> Stop &amp; save
              </PillButton>
            </div>
          </div>
        )}

        {feedback && <FeedbackBanner message={feedback} />}

        <div className="sd-note">
          <ShieldCheck size={14} strokeWidth={1.6} />
          <span>Sensitive fields and passwords are never recorded. Send, delete, and pay steps always ask to confirm on replay.</span>
        </div>
      </SurfaceCard>

      <SurfaceCard
        title="Saved recordings"
        meta={status.recordings.length + " saved"}
      >
        {status.recordings.length === 0 ? (
          <div className="sd-empty">
            No recordings saved yet. Click Start recording, walk through your steps in Chrome, then click Stop &amp; save.
          </div>
        ) : (
          <div className="sd-list">
            {status.recordings.map((rec) => (
              <div key={rec.id} className="sd-row sd-row-stack">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div className="sd-row-main">
                    <span className="sd-row-title">{rec.name}</span>
                    <span className="sd-row-desc">
                      {rec.steps.length} step(s)
                      {rec.parameters.length > 0 ? " · params: " + rec.parameters.join(", ") : ""}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <PillButton size="sm" variant="primary" onClick={() => void handleReplay(rec.id)}>
                      <Play size={12} strokeWidth={1.6} /> Replay
                    </PillButton>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      title="Delete"
                      aria-label="Delete recording"
                      onClick={() => void handleDelete(rec.id)}
                    >
                      <Trash2 size={13} strokeWidth={1.6} />
                    </button>
                  </div>
                </div>
                {rec.parameters.length > 0 && (
                  <div className="sd-field-row">
                    {rec.parameters.map((p) => (
                      <div className="sd-field" key={p}>
                        <label>{p}</label>
                        <input
                          className="sd-input"
                          type="text"
                          placeholder={p}
                          value={paramValues[rec.id]?.[p] ?? ""}
                          onChange={(e) =>
                            setParamValues((prev) => ({
                              ...prev,
                              [rec.id]: { ...(prev[rec.id] ?? {}), [p]: e.target.value },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};

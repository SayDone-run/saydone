import React from "react";
import { Mic, MicOff, SlidersHorizontal, Zap } from "lucide-react";
import type { OrbitState, VoiceSessionSnapshot } from "../../shared/types";
import { OrbitCoreCanvas } from "./OrbitCoreCanvas";

const STATE_META: Record<OrbitState, { label: string; color: string }> = {
  idle: { label: "Idle", color: "#E5E7EB" },
  listening: { label: "Listening", color: "#F5F5F7" },
  thinking: { label: "Thinking", color: "#D2D2D7" },
  acting: { label: "Acting", color: "#D2D2D7" },
  confirm: { label: "Confirm", color: "#FFFFFF" },
  done: { label: "Done", color: "#F5F5F7" },
};

const TIER_LABELS: Record<string, string> = {
  tier1_native_api: "Tier 1 · Native OS",
  tier2_fs_browser: "Tier 2 · FS & Browser",
  tier3_screen_vision: "Tier 3 · Smart Vision",
  tier4_confirm_guard: "Tier 4 · Confirm Gate",
};

interface HudPillProps {
  session: VoiceSessionSnapshot;
  voiceName: string;
  settingsOpen: boolean;
  onToggleMic: () => void;
  onBargeIn: () => void;
  onToggleSettings: () => void;
}

export const HudPill: React.FC<HudPillProps> = ({
  session,
  voiceName,
  settingsOpen,
  onToggleMic,
  onBargeIn,
  onToggleSettings,
}) => {
  const meta = STATE_META[session.state];
  const isListening = session.state === "listening";

  return (
    <div className="hud-pill" role="region" aria-label="SayDone Floating HUD">
      <div className="hud-orbit-wrap">
        <OrbitCoreCanvas state={session.state} size={64} />
      </div>

      <div className="hud-center">
        <div className="hud-meta-row">
          <span className="state-pill">
            <span className="state-dot" style={{ background: meta.color }} />
            {meta.label}
          </span>
          <span className="barge-badge">
            Barge-in {session.bargeInLatencyMs}ms
          </span>
          <span className="tier-chip">
            {session.activeTier ? TIER_LABELS[session.activeTier] : `${voiceName} · 48kHz`}
          </span>
        </div>

        <div className="hud-transcript">
          {session.transcript || "Press ⌥ Space or speak — SayDone is ready."}
        </div>

        <div className="hud-sub-row">
          <div className="waveform" aria-hidden="true">
            {session.waveform.map((amp, idx) => (
              <span
                key={idx}
                className="wave-bar"
                style={{
                  height: `${Math.max(3, Math.round(amp * 15))}px`,
                  background:
                    session.state === "confirm"
                      ? "rgba(255, 255, 255, 0.42)"
                      : session.state === "thinking"
                        ? "rgba(255, 255, 255, 0.42)"
                        : "rgba(255, 255, 255, 0.42)",
                }}
              />
            ))}
          </div>
          <span style={{ fontSize: 11, color: "var(--ink-3)" }}>
            {session.assistantReply || "Native OS APIs active · Zero cursor hijack"}
          </span>
        </div>
      </div>

      <div className="hud-actions">
        <button
          type="button"
          className={`icon-btn ${isListening ? "active" : ""}`}
          onClick={onToggleMic}
          title={isListening ? "Stop listening" : "Start listening"}
        >
          {isListening ? <Mic size={16} /> : <MicOff size={16} />}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onBargeIn}
          title="Instant Barge-in (<150ms)"
        >
          <Zap size={15} />
        </button>

        <button
          type="button"
          className={`icon-btn ${settingsOpen ? "active" : ""}`}
          onClick={onToggleSettings}
          title="Settings"
        >
          <SlidersHorizontal size={15} />
        </button>
      </div>
    </div>
  );
};

import React from "react";
import { Mic, MicOff, SlidersHorizontal, Square, Zap } from "lucide-react";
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

const LIVE_STATES = new Set<OrbitState>(["listening", "thinking", "acting"]);

const TIER_LABELS: Record<string, string> = {
  tier1_native_api: "Native OS",
  tier2_fs_browser: "Files & browser",
  tier3_screen_vision: "Smart Vision",
  tier4_confirm_guard: "Needs your OK",
};

interface HudPillProps {
  session: VoiceSessionSnapshot;
  voiceName: string;
  settingsOpen: boolean;
  onToggleMic: () => void;
  onBargeIn: () => void;
  onEmergencyStop?: () => void;
  onToggleSettings: () => void;
}

export const HudPill: React.FC<HudPillProps> = ({
  session,
  voiceName,
  settingsOpen,
  onToggleMic,
  onBargeIn,
  onEmergencyStop,
  onToggleSettings,
}) => {
  const meta = STATE_META[session.state];
  const isListening = session.state === "listening";

  return (
    <div className="hud-pill" role="region" aria-label="SayDone Floating HUD">
      <div className="hud-orbit-wrap">
        <OrbitCoreCanvas state={session.state} size={30} />
      </div>

      <div className="hud-center">
        <div className="hud-meta-row">
          <span
            className={`hud-state${LIVE_STATES.has(session.state) ? " is-live" : ""}`}
            aria-live="polite"
          >
            {meta.label}
          </span>
          <span className="hud-detail">
            {session.activeTier ? TIER_LABELS[session.activeTier] : voiceName}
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
          <span className="hud-helper">
            {session.assistantReply || "Ready when you are"}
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
          onClick={onEmergencyStop ?? onBargeIn}
          title="Stop (Double Esc within 1s)"
          aria-label="Stop"
        >
          <Square size={13} />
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

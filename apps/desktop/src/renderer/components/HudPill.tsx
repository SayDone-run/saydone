import React from "react";
import { Mic, MicOff, SlidersHorizontal, Square, Zap } from "lucide-react";
import type { OrbitState, VoiceSessionSnapshot } from "../../shared/types";
import { OrbitCoreCanvas } from "./OrbitCoreCanvas";

const STATE_META: Record<OrbitState, { label: string }> = {
  idle: { label: "Idle" },
  listening: { label: "Listening" },
  thinking: { label: "Thinking" },
  acting: { label: "Acting" },
  confirm: { label: "Confirm" },
  done: { label: "Done" },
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
            className={LIVE_STATES.has(session.state) ? "hud-state is-live" : "hud-state"}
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
                style={{ height: Math.max(3, Math.round(amp * 14)) + "px" }}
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
          className={isListening ? "icon-btn active" : "icon-btn"}
          onClick={onToggleMic}
          title={isListening ? "Stop listening" : "Start listening"}
          aria-label={isListening ? "Stop listening" : "Start listening"}
        >
          {isListening ? <Mic size={16} strokeWidth={1.6} /> : <MicOff size={16} strokeWidth={1.6} />}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onEmergencyStop ?? onBargeIn}
          title="Stop (Double Esc within 1s)"
          aria-label="Stop"
        >
          <Square size={13} strokeWidth={1.6} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onBargeIn}
          title="Instant Barge-in (<150ms)"
          aria-label="Instant Barge-in"
        >
          <Zap size={15} strokeWidth={1.6} />
        </button>

        <button
          type="button"
          className={settingsOpen ? "icon-btn active" : "icon-btn"}
          onClick={onToggleSettings}
          title="Settings"
          aria-label="Settings"
        >
          <SlidersHorizontal size={15} strokeWidth={1.6} />
        </button>
      </div>
    </div>
  );
};

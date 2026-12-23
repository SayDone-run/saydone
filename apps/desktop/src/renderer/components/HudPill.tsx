import React, { useState } from "react";
import { Crosshair, Keyboard, Mic, SlidersHorizontal, Square, X } from "lucide-react";
import type { OrbitState, VoiceSessionSnapshot } from "../../shared/types";
import { OrbitCoreCanvas } from "./OrbitCoreCanvas";

const STATE_LABEL: Record<OrbitState, string> = {
  idle: "Ready",
  listening: "Listening",
  thinking: "Thinking",
  acting: "Working",
  confirm: "Needs your OK",
  done: "Done",
};

const TIER_LABELS: Record<string, string> = {
  tier1_native_api: "On this computer",
  tier2_fs_browser: "Files and browser",
  tier3_screen_vision: "Looking at the screen",
};

/** Answers come as Markdown; the panel shows plain words. */
export const plainReply = (text: string): string =>
  text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();

/** Words light up one after another, like speech being written down. */
const LitWords: React.FC<{ text: string }> = ({ text }) => (
  <React.Fragment key={text}>
    {text.split(/\s+/).map((word, i) => (
      <span key={i} className="hud-word" style={{ animationDelay: `${Math.min(i, 24) * 55}ms` }}>
        {word}{" "}
      </span>
    ))}
  </React.Fragment>
);

interface HudPillProps {
  session: VoiceSessionSnapshot;
  hotkey: string;
  settingsOpen: boolean;
  onToggleMic: () => void;
  onBargeIn: () => void;
  onEmergencyStop?: () => void;
  onToggleSettings: () => void;
  onType?: (text: string) => void;
  onPoint?: () => void;
  onUnpoint?: () => void;
}

export const HudPill: React.FC<HudPillProps> = ({
  session,
  hotkey,
  settingsOpen,
  onToggleMic,
  onBargeIn,
  onEmergencyStop,
  onToggleSettings,
  onType,
  onPoint,
  onUnpoint,
}) => {
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const { state } = session;
  const isListening = state === "listening";
  const isWorking = state === "thinking" || state === "acting";
  const micLabel = isListening ? "Stop listening" : isWorking ? "Interrupt and speak" : "Start listening";
  const detail = isWorking
    ? session.activeTier && TIER_LABELS[session.activeTier]
    : isListening
      ? ""
      : plainReply(session.assistantReply) || `Press ${hotkey} and speak`;

  // Loudness of the voice, 0 to 1: the coloured circle grows with it.
  const loud = isListening && session.waveform.length > 0 ? Math.min(1, Math.max(...session.waveform)) : 0;

  return (
    <div className={`hud-pill is-${state}`} role="region" aria-label="SayDone Floating HUD">
      <div className="hud-orbit-wrap">
        <OrbitCoreCanvas state={state} size={44} />
      </div>

      <div className="hud-center">
        {typing && !isListening ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim() || isWorking) return;
              onType?.(draft.trim());
              setDraft("");
            }}
          >
            <input
              className="hud-type"
              autoFocus
              aria-label="Type what to do"
              placeholder={session.transcript || "Type what to do"}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setTyping(false);
              }}
            />
          </form>
        ) : (
          <div className="hud-transcript"><LitWords text={session.transcript || "What should I do?"} /></div>
        )}
        {session.pointed && (
          <span className="hud-pointed">
            <Crosshair size={12} strokeWidth={2} aria-hidden="true" />
            <span>{session.pointed}</span>
            <button type="button" onClick={onUnpoint} title="Forget it" aria-label="Forget what I pointed at">
              <X size={12} strokeWidth={2} />
            </button>
          </span>
        )}
        <div className={state === "done" && !settingsOpen ? "hud-sub is-answer" : "hud-sub"}>
          <span className={isListening || isWorking ? "hud-state is-live" : "hud-state"} aria-live="polite">
            {STATE_LABEL[state]}
          </span>
          {detail && <span className="hud-detail">{detail}</span>}
        </div>
      </div>

      {isListening && (
        <div className="waveform" aria-hidden="true">
          {session.waveform.map((amp, idx) => (
            <span key={idx} className="wave-bar" style={{ height: Math.max(3, Math.round(amp * 26)) + "px" }} />
          ))}
        </div>
      )}

      <div className="hud-actions">
        {onPoint && !isListening && !isWorking && (
          <button
            type="button"
            className={session.pointed ? "hud-btn is-on" : "hud-btn"}
            onClick={onPoint}
            title="Point at something (Ctrl+Alt+Space)"
            aria-label="Point at something"
          >
            <Crosshair size={18} strokeWidth={1.7} />
          </button>
        )}
        {onType && (
          <button
            type="button"
            className={typing ? "hud-btn is-on" : "hud-btn"}
            onClick={() => setTyping((v) => !v)}
            title={typing ? "Hide the text field" : "Type instead of speaking"}
            aria-label={typing ? "Hide the text field" : "Type instead of speaking"}
          >
            <Keyboard size={18} strokeWidth={1.7} />
          </button>
        )}
        <button
          type="button"
          className={settingsOpen ? "hud-btn is-on" : "hud-btn"}
          onClick={onToggleSettings}
          title="Settings"
          aria-label="Settings"
        >
          <SlidersHorizontal size={18} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className={isWorking ? "hud-btn hud-stop is-on" : state === "idle" ? "hud-btn hud-stop is-quiet" : "hud-btn hud-stop"}
          onClick={onEmergencyStop ?? onBargeIn}
          title="Stop (press Esc twice)"
          aria-label="Stop"
        >
          <Square size={13} strokeWidth={0} fill="currentColor" />
          {isWorking && <span>Stop</span>}
        </button>
        <button
          type="button"
          className="hud-mic"
          style={{ "--loud": loud } as React.CSSProperties}
          onClick={isWorking ? onBargeIn : onToggleMic}
          title={micLabel}
          aria-label={micLabel}
        >
          <span className="hud-mic-color" aria-hidden="true"><i /><i /><i /><i /></span>
          <span className="hud-mic-glass" aria-hidden="true" />
          <Mic size={24} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
};

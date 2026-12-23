import React, { useEffect, useState } from "react";
import { Languages } from "lucide-react";
import type { AppSettings } from "../../shared/types";
import { SUPPORTED_LANGUAGES } from "../../shared/voices";
import { callTranslation } from "../audio/callTranslation";
import { FeedbackBanner, PillButton, SurfaceCard } from "./ui";

/** Subtitles, and a voice in the headphones, for what the other person says in any call. */
export const CallTranslationCard: React.FC<{ settings: AppSettings }> = ({ settings }) => {
  const [state, setState] = useState(callTranslation.get());
  const [to, setTo] = useState(settings.language === "auto" ? "en" : settings.language);
  const [from, setFrom] = useState("auto");
  const [voice, setVoice] = useState(false);
  useEffect(() => callTranslation.watch(setState), []);

  const busy = state.on || state.starting;
  const last = state.lines[state.lines.length - 1];
  return (
    <SurfaceCard title={<><Languages size={16} strokeWidth={1.6} /> Call translation</>}>
      <div className="sd-note">
        <span>
          SayDone listens to the sound of this computer, so it works with any call program, and shows what the other
          person says as subtitles in your language. It is off until you start it here. Tell the people in the call
          that their speech is being translated by a program.
        </span>
      </div>
      <div className="sd-field-row">
        <div className="sd-field">
          <label htmlFor="sd-call-from">They speak</label>
          <select id="sd-call-from" className="sd-select" value={from} disabled={busy} onChange={(e) => setFrom(e.target.value)}>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.code === "auto" ? "Any language (detect)" : l.label}</option>
            ))}
          </select>
        </div>
        <div className="sd-field">
          <label htmlFor="sd-call-to">Translate into</label>
          <select id="sd-call-to" className="sd-select" value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
            {SUPPORTED_LANGUAGES.filter((l) => l.code !== "auto").map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        </div>
      </div>
      <label className="profile-consent">
        <input type="checkbox" checked={voice} disabled={busy} onChange={(e) => setVoice(e.target.checked)} />
        <span>
          <strong>Also say the translation aloud</strong>
          Use headphones. While the translation is spoken SayDone does not listen, so words said in that moment are
          missed. Subtitles alone miss nothing.
        </span>
      </label>
      <div className="ext-form-actions">
        {state.on ? (
          <PillButton variant="secondary" onClick={() => callTranslation.stop()}>Stop translating</PillButton>
        ) : (
          <PillButton variant="primary" disabled={state.starting} onClick={() => void callTranslation.start({ to, from, voice })}>
            {state.starting ? "Starting…" : "Start translating"}
          </PillButton>
        )}
      </div>
      {state.on && (
        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">{last ? last.translated || last.original : "Listening…"}</span>
            {last?.translated && <span className="sd-row-desc">{last.original}</span>}
          </div>
        </div>
      )}
      {state.problem && <FeedbackBanner message={state.problem} />}
    </SurfaceCard>
  );
};

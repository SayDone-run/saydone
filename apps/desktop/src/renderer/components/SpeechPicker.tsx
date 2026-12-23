import React, { useEffect, useState } from "react";
import { getSpeechService, SPEECH_SERVICES } from "../../shared/speech";
import type { AppSettings, KeyOwner, SpeechServiceId } from "../../shared/types";

interface SpeechPickerProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
}

const JOBS = [
  { id: "listen", label: "Who listens", can: "listens" },
  { id: "speak", label: "Who answers aloud", can: "speaks" },
] as const;

/** The person picks who turns speech into text and who answers, and brings their own key. */
export const SpeechPicker: React.FC<SpeechPickerProps> = ({ settings, onUpdate }) => {
  const speech = settings.speech ?? { listen: "auto", speak: "auto" };
  const [saved, setSaved] = useState<KeyOwner[]>([]);
  const [drafts, setDrafts] = useState<Partial<Record<KeyOwner, string>>>({});

  useEffect(() => {
    void window.saydone?.savedKeys?.().then(setSaved);
  }, [settings.provider.hasStoredKey]);

  const saveKey = async (owner: KeyOwner) => {
    const key = drafts[owner]?.trim();
    if (!key) return;
    await window.saydone?.saveApiKey(owner, key);
    setDrafts((prev) => ({ ...prev, [owner]: "" }));
    setSaved((prev) => [...new Set([...prev, owner])]);
  };

  const chosen = [...new Set([speech.listen, speech.speak])].map(getSpeechService);

  return (
    <>
      <div className="sd-field-row">
        {JOBS.map((job) => (
          <div className="sd-field" key={job.id}>
            <label htmlFor={`sd-speech-${job.id}`}>{job.label}</label>
            <select
              id={`sd-speech-${job.id}`}
              className="sd-select"
              value={speech[job.id]}
              onChange={(e) => onUpdate({ speech: { ...speech, [job.id]: e.target.value as SpeechServiceId } })}
            >
              {SPEECH_SERVICES.filter((s) => s[job.can]).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      <div className="sd-field">
        <label htmlFor="sd-answers">How to answer</label>
        <select
          id="sd-answers"
          className="sd-select"
          value={settings.answers ?? "same"}
          onChange={(e) => onUpdate({ answers: e.target.value as AppSettings["answers"] })}
        >
          <option value="same">Like I ask: voice to voice, text to text</option>
          <option value="voice">Always aloud</option>
          <option value="text">Only in writing</option>
        </select>
      </div>

      <label className="profile-consent">
        <input
          type="checkbox"
          checked={settings.earlySteps !== false}
          onChange={() => onUpdate({ earlySteps: settings.earlySteps === false })}
        />
        <span>
          <strong>Open programs while I am still speaking</strong>
          Only brings a program you name to the front. Nothing else starts early.
        </span>
      </label>

      {chosen.map((service) => {
        const owner = service.keyProvider;
        return (
          <div className="sd-field" key={service.id} style={{ marginBottom: 12 }}>
            <span className="sd-row-desc">
              {service.label}: {service.note}
              {owner && !saved.includes(owner) ? " Until its key is saved, this computer does the work." : ""}
            </span>
            {owner && (
              <input
                className="sd-input"
                type="password"
                aria-label={`${service.label} key`}
                placeholder={
                  saved.includes(owner) ? "•••••••••••• (saved on this computer)" : `Key from ${service.keyUrl?.replace("https://", "")}`
                }
                value={drafts[owner] ?? ""}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [owner]: e.target.value }))}
                onBlur={() => void saveKey(owner)}
              />
            )}
          </div>
        );
      })}
    </>
  );
};

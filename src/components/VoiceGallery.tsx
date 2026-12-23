"use client";

import { useState } from "react";
import { TONE_IDS, type CosmicVoice, type ToneId } from "@/data/voices";
import type { Dict } from "@/i18n/en";
import { fmt } from "@/i18n/format";
import { VoicePills, type VoicePillsText } from "./VoicePills";

/** The texts this gallery needs: a part of `voices` in the dictionary, handed over by the page. */
export type VoiceGalleryText = VoicePillsText & Pick<Dict["voices"], "note" | "tone">;

export function VoiceGallery({ voices, t }: { voices: CosmicVoice[]; t: VoiceGalleryText }) {
  const [toneId, setToneId] = useState<ToneId>("direct");
  const tone = t.tone;
  const activeTone = tone.modes[toneId];

  return (
    <div>
      <p className="meta-quiet" style={{ margin: "0 0 20px" }}>
        {t.note}
      </p>

      <VoicePills voices={voices} t={t} />

      <section style={{ marginTop: "72px" }}>
        <span className="eyebrow">{tone.eyebrow}</span>
        <h2 className="section-h2">{tone.title}</h2>
        <p className="section-sub">{tone.sub}</p>

        <div className="pill-group" role="tablist" aria-label={tone.selectorAria}>
          {TONE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={toneId === id}
              className={toneId === id ? "pill-btn active" : "pill-btn"}
              onClick={() => setToneId(id)}
            >
              {tone.modes[id].label}
            </button>
          ))}
        </div>

        <div className="tone-preview">
          <div className="meta-quiet">{fmt(tone.modeLine, { label: activeTone.label, summary: activeTone.summary })}</div>
          <p className="tone-quote">{fmt(tone.quote, { text: activeTone.example })}</p>
        </div>
      </section>
    </div>
  );
}

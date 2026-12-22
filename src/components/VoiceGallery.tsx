"use client";

import { useState } from "react";
import { TONE_MODES, VOICE_LANG_NOTE } from "@/data/voices";
import { VoicePills } from "./VoicePills";

export function VoiceGallery() {
  const [toneId, setToneId] = useState<(typeof TONE_MODES)[number]["id"]>("direct");
  const activeTone = TONE_MODES.find((t) => t.id === toneId) ?? TONE_MODES[1];

  return (
    <div>
      <p className="meta-quiet" style={{ margin: "0 0 20px" }}>
        {VOICE_LANG_NOTE}
      </p>

      <VoicePills />

      <section style={{ marginTop: "72px" }}>
        <span className="eyebrow">Character and tone control</span>
        <h2 className="section-h2">Switch character without switching models.</h2>
        <p className="section-sub">
          Every reply can be Polite, Direct, or Unfiltered. Your own voice clone is coming soon.
        </p>

        <div className="pill-group" role="tablist" aria-label="Tone mode selector">
          {TONE_MODES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={toneId === t.id}
              className={toneId === t.id ? "pill-btn active" : "pill-btn"}
              onClick={() => setToneId(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="tone-preview">
          <div className="meta-quiet">{activeTone.label} mode: {activeTone.summary}</div>
          <p className="tone-quote">&ldquo;{activeTone.example}&rdquo;</p>
        </div>
      </section>
    </div>
  );
}

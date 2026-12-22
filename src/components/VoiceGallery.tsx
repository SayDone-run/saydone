"use client";

import { useRef, useState } from "react";
import { COSMIC_VOICES, TONE_MODES, VOICE_LANG_NOTE, type CosmicVoice, type VoiceLang } from "@/data/voices";
import { PauseIcon, PlayIcon } from "./Icons";

const BAR_HEIGHTS = [7, 14, 20, 11, 18, 9, 16, 22, 13, 19, 8, 15, 11, 17, 9, 13];

export function VoiceGallery() {
  const [filter, setFilter] = useState<"All" | "Female" | "Male">("All");
  const [toneId, setToneId] = useState<(typeof TONE_MODES)[number]["id"]>("direct");
  const [lang, setLang] = useState<VoiceLang>("en");
  const [playingSlug, setPlayingSlug] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const visibleVoices = COSMIC_VOICES.filter((v) =>
    filter === "All" ? true : v.gender === filter
  );
  const activeTone = TONE_MODES.find((t) => t.id === toneId) ?? TONE_MODES[1];

  function togglePlay(voice: CosmicVoice) {
    if (playingSlug === voice.slug && audioRef.current) {
      audioRef.current.pause();
      setPlayingSlug(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(lang === "ru" ? voice.audioSrcRu : voice.audioSrc);
    audioRef.current = audio;
    setPlayingSlug(voice.slug);
    audio.play().catch(() => {
      setPlayingSlug(null);
    });
    audio.onended = () => {
      setPlayingSlug((cur) => (cur === voice.slug ? null : cur));
    };
  }

  return (
    <div>
      <div className="voice-controls-bar">
        <div className="pill-group" role="tablist" aria-label="Filter voices by profile">
          {(["All", "Female", "Male"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={filter === tab}
              className={filter === tab ? "pill-btn active" : "pill-btn"}
              onClick={() => setFilter(tab)}
            >
              {tab === "All" ? "All 10 Voices" : tab === "Female" ? "Female (4)" : "Male (6)"}
            </button>
          ))}
        </div>

        <div className="pill-group" role="tablist" aria-label="Preview language">
          {(["en", "ru"] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={lang === l}
              className={lang === l ? "pill-btn active" : "pill-btn"}
              onClick={() => {
                if (audioRef.current) audioRef.current.pause();
                setPlayingSlug(null);
                setLang(l);
              }}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <p className="meta-quiet" style={{ margin: "0 0 20px" }}>
        48 kHz studio mastered · {VOICE_LANG_NOTE}
      </p>

      <div className="voice-grid">
        {visibleVoices.map((voice) => {
          const isPlaying = playingSlug === voice.slug;
          return (
            <article
              key={voice.slug}
              className={isPlaying ? "voice-card playing" : "voice-card"}
            >
              <div>
                <div className="voice-card-top">
                  <div>
                    <h3 className="voice-name">{voice.name}</h3>
                    <div className="voice-meta">
                      {voice.gender} · Age {voice.ageProfile} · {voice.sampleRate}
                    </div>
                  </div>
                  {voice.badge ? <span className="voice-badge">{voice.badge}</span> : null}
                </div>
                <p style={{ fontSize: "14.5px", lineHeight: 1.55, color: "var(--ink-2)", marginTop: "14px" }}>
                  {voice.timbre}
                </p>
                <p style={{ fontSize: "13px", color: "var(--ink-3)", marginTop: "8px" }}>
                  Best for: {voice.role}
                </p>
              </div>

              <div className="voice-play-row">
                <button
                  type="button"
                  className="play-circle"
                  onClick={() => togglePlay(voice)}
                  aria-label={isPlaying ? `Pause ${voice.name}` : `Play ${voice.name} voice demo`}
                >
                  {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                </button>
                <div className="voice-bars" aria-hidden="true">
                  {BAR_HEIGHTS.map((h, i) => (
                    <span
                      key={i}
                      style={{
                        height: `${isPlaying ? Math.max(6, ((h + i * 3) % 22) + 2) : h}px`,
                      }}
                    />
                  ))}
                </div>
                <span className="meta-quiet">{isPlaying ? "PLAYING" : lang.toUpperCase()}</span>
              </div>
            </article>
          );
        })}
      </div>

      <section style={{ marginTop: "72px" }}>
        <span className="eyebrow">CHARACTER &amp; TONE CONTROL</span>
        <h2 className="section-h2">Switch character without switching models.</h2>
        <p className="section-sub">
          Every cosmic voice — and your own voice clone — adapts instantly between Polite, Direct, and Unfiltered delivery.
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
          <div className="meta-quiet">{activeTone.label.toUpperCase()} MODE · {activeTone.summary}</div>
          <p className="tone-quote">&ldquo;{activeTone.example}&rdquo;</p>
        </div>
      </section>
    </div>
  );
}

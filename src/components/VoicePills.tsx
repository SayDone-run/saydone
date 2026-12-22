"use client";

import { useEffect, useRef, useState } from "react";
import { COSMIC_VOICES, type CosmicVoice, type VoiceLang } from "@/data/voices";

const WAVE = [0.35, 0.6, 0.85, 0.5, 0.95, 0.4, 0.7, 1, 0.55, 0.8, 0.3, 0.65, 0.9, 0.45, 0.75, 0.5, 0.85, 0.35, 0.6, 0.4];

/** Dark glass ball with soft bands of light; it comes alive while the voice speaks. */
function VoiceOrb() {
  return (
    <span className="vpill-badge" aria-hidden="true">
      <i className="orb-blue" />
      <i className="orb-amber" />
      <i className="orb-mint" />
      <svg viewBox="0 0 48 48" fill="#fff">
        <path className="orb-w1" d="M14 24c3-.2 3.700-5 5.500-5s2.500 4.800 5.500 5c-3 .2-3.700 5-5.500 5s-2.500-4.800-5.500-5z" />
        <path className="orb-w2" d="M22 24c3-.3 3.500-9 5.500-9s2.500 8.700 5.500 9c-3 .3-3.500 9-5.500 9s-2.500-8.700-5.500-9z" />
      </svg>
    </span>
  );
}

function PlayGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#0A0B0E" stroke="#0A0B0E" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 5.5v13l10.5-6.5z" />
    </svg>
  );
}

function PauseGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#0A0B0E" aria-hidden="true">
      <rect x="6.5" y="5" width="4" height="14" rx="1" />
      <rect x="13.5" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

export function VoicePills({ voices = COSMIC_VOICES, describe = true }: { voices?: CosmicVoice[]; describe?: boolean }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [langs, setLangs] = useState<Record<string, VoiceLang>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audioRef.current?.pause(), []);

  function stop() {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(null);
  }

  function play(voice: CosmicVoice, lang: VoiceLang) {
    audioRef.current?.pause();
    const audio = new Audio(lang === "ru" ? voice.audioSrcRu : voice.audioSrc);
    audioRef.current = audio;
    setPlaying(voice.slug);
    audio.onended = () => {
      if (audioRef.current === audio) stop();
    };
    audio.play().catch(() => {
      if (audioRef.current === audio) stop();
    });
  }

  function toggle(voice: CosmicVoice) {
    if (playing === voice.slug) return stop();
    play(voice, langs[voice.slug] ?? "en");
  }

  function setLang(voice: CosmicVoice, lang: VoiceLang) {
    setLangs((s) => ({ ...s, [voice.slug]: lang }));
    if (playing === voice.slug) play(voice, lang);
  }

  return (
    <ul className="vpill-grid" aria-label="SayDone voice previews">
      {voices.map((voice) => {
        const isPlaying = playing === voice.slug;
        const lang = langs[voice.slug] ?? "en";
        return (
          <li key={voice.slug} className={isPlaying ? "vpill playing" : "vpill"}>
            <VoiceOrb />
            <div className="vpill-mid">
              <div className="vpill-head">
                <h3 className="vpill-name">{voice.name}</h3>
                <span className="vpill-tag">
                  {voice.gender} · {voice.timbre.split(",")[0]}
                </span>
              </div>
              <div className="vpill-wave" aria-hidden="true">
                {WAVE.map((h, i) => (
                  <span key={i} style={{ height: Math.round(4 + h * 14) + "px", animationDelay: -((i * 137) % 900) + "ms" }} />
                ))}
              </div>
              {describe ? <p className="vpill-desc">Best for {voice.role.toLowerCase()}</p> : null}
            </div>
            <div className="vpill-lang" role="group" aria-label={voice.name + " preview language"}>
              {(["en", "ru"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={lang === l}
                  aria-label={voice.name + (l === "en" ? " in English" : " in Russian")}
                  className={lang === l ? "on" : undefined}
                  onClick={() => setLang(voice, l)}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="vpill-play"
              onClick={() => toggle(voice)}
              aria-pressed={isPlaying}
              aria-label={(isPlaying ? "Pause " : "Play ") + voice.name + (lang === "ru" ? " Russian" : " English") + " sample"}
            >
              {isPlaying ? <PauseGlyph /> : <PlayGlyph />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

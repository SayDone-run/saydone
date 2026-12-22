"use client";

import { useEffect, useRef, useState } from "react";
import { COSMIC_VOICES, type CosmicVoice, type VoiceLang } from "@/data/voices";

const WAVE = [0.35, 0.6, 0.85, 0.5, 0.95, 0.4, 0.7, 1, 0.55, 0.8, 0.3, 0.65, 0.9, 0.45, 0.75, 0.5, 0.85, 0.35, 0.6, 0.4];

function DotRing() {
  const dots = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    return <circle key={i} cx={12 + Math.cos(a) * 7} cy={12 + Math.sin(a) * 7} r={1.15} />;
  });
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="#D7DAE0" aria-hidden="true">
      {dots}
      <circle cx="12" cy="12" r="1.3" fill="#8E939C" />
    </svg>
  );
}

function DotWaveIcon() {
  const cols = [1, 2, 3, 2, 1];
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="#0A0B0E" aria-hidden="true">
      {cols.map((n, c) =>
        Array.from({ length: n * 2 - 1 }, (_, k) => (
          <circle key={c + "-" + k} cx={2 + c * 4} cy={10 + (k - (n - 1)) * 3.2} r={1.2} />
        ))
      )}
    </svg>
  );
}

function PauseGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="#0A0B0E" aria-hidden="true">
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
            <span className="vpill-badge" aria-hidden="true">
              <DotRing />
            </span>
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
              {isPlaying ? <PauseGlyph /> : <DotWaveIcon />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { GlassStars } from "@/components/GlassStars";

/** Start of each scene in the video, in seconds. */
const SCENES = [
  { at: 0, name: "Search" },
  { at: 11.42, name: "Sign up" },
  { at: 26.95, name: "Email" },
  { at: 43.37, name: "Word" },
  { at: 58.72, name: "PDF" },
  { at: 65.73, name: "Excel" },
];

/** What is said to SayDone, when, and how loud it is (one digit for each twelfth of a second). */
const SPEECH = [
  { from: 0.29, to: 3.59, said: "Search this shop for standing desks and tell me the cheapest one", loud: "0000293646915598883117588734351343000000" },
  { from: 11.76, to: 17.66, said: "Create an account here. Name Anna Berg, email anna@example.com, company Berg Interiors", loud: "00002998578289710026545598201697646748285693166610176887955285431000000" },
  { from: 22.79, to: 24.06, said: "Yes, go ahead", loud: "0059629999200000" },
  { from: 27.31, to: 33.84, said: "Write an email to leo@example.com. Tell him the proposal is ready, and ask if we can talk on Friday. Then send it", loud: "0000297789498999365675485134230004889475979779551037244362726479994627443100000" },
  { from: 39.27, to: 40.54, said: "Yes, send it", loud: "0019547999100000" },
  { from: 43.7, to: 50.91, said: "Create a short Word proposal for Berg Interiors. A new website in three stages, with goals and a budget table in euros with the total. Then open it", loud: "000699949949356968549644664421008999298736528663499977974579569925329642009873221000000" },
  { from: 59.08, to: 61.42, said: "Convert this proposal to PDF and open it", loud: "00069995669733697583441000000" },
  { from: 66.06, to: 72.48, said: "Make an Excel report from my sales file. Add the profit and the margin for every month, and the totals for the year. Then open it", loud: "00004856266618335458414232000652581857783546766621464467304444310044534311000" },
];
const BARS = 22;

export function HeroDemo() {
  const video = useRef<HTMLVideoElement>(null);
  const wave = useRef<HTMLSpanElement>(null);
  const stoppedByPerson = useRef(false);
  const [src, setSrc] = useState<string>();
  const [scene, setScene] = useState(0);
  const [speech, setSpeech] = useState(0);
  const [words, setWords] = useState(99);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [sound, setSound] = useState(false);

  useEffect(() => {
    setSrc(window.matchMedia("(max-width: 760px)").matches ? "/video/saydone-demo-phone.mp4" : "/video/saydone-demo.mp4");
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!src || !el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) stoppedByPerson.current = true;
    // The video runs only while it is on the screen.
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) el.pause();
      else if (!stoppedByPerson.current) void el.play().catch(() => undefined);
    }, { threshold: 0.25 });
    seen.observe(el);
    return () => seen.disconnect();
  }, [src]);

  // The spoken words appear, and the wave moves, together with the voice.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const step = () => {
      frame = requestAnimationFrame(step);
      const now = video.current?.currentTime ?? 0;
      const i = Math.max(0, SPEECH.findLastIndex((s) => now >= s.from - 0.35));
      const { from, to, said, loud } = SPEECH[i];
      setScene(Math.max(0, SCENES.findLastIndex((s) => now >= s.at)));
      setSpeech(i);
      setWords(Math.ceil(Math.min(1, Math.max(0, (now - from) / (to - from - 0.4))) * said.split(" ").length));
      const at = (now - from) * 12;
      wave.current?.childNodes.forEach((bar, b) => {
        const level = Number(loud[Math.round(at - Math.abs(b - (BARS - 1) / 2) * 0.7)] ?? 0) / 9;
        (bar as HTMLElement).style.transform = `scaleY(${0.12 + 0.88 * level * (0.55 + 0.45 * Math.cos(b * 2.1))})`;
      });
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const play = () => {
    stoppedByPerson.current = false;
    void video.current?.play().catch(() => undefined);
  };
  const toggle = () => {
    if (video.current?.paused) return play();
    stoppedByPerson.current = true;
    video.current?.pause();
  };
  const toggleSound = () => {
    const el = video.current;
    if (!el) return;
    el.muted = sound;
    setSound(!sound);
    if (!sound) play();
  };
  const jump = (at: number) => {
    if (video.current) video.current.currentTime = at + 0.02;
    play();
  };

  const list = SPEECH[speech].said.split(" ");
  return (
    <figure className="hero-demo">
      <GlassStars />
      <div className="hero-demo-screen">
        <picture>
          <source media="(max-width: 760px)" srcSet="/video/saydone-demo-phone.jpg" />
          <img src="/video/saydone-demo.jpg" alt="SayDone has made a Word proposal with a budget table" />
        </picture>
        <video
          ref={video}
          src={src}
          muted
          loop
          playsInline
          preload="metadata"
          aria-label="Screen recording: by voice, SayDone searches a shop, creates an account, sends an email after a spoken yes, writes a Word proposal, turns it into a PDF and makes an Excel report from a sales file"
          onPlay={() => setPlaying(true)}
          onPlaying={() => setStarted(true)}
          onPause={() => setPlaying(false)}
          className={started ? "started" : undefined}
        />
      </div>
      <figcaption>
        <span className="hero-demo-text">
          <span className="hero-demo-wave" ref={wave} aria-hidden="true">
            {Array.from({ length: BARS }, (_, i) => <i key={i} />)}
          </span>
          <span className="hero-demo-said">
            &ldquo;{list.map((word, i) => <span key={i} className={i < words ? undefined : "later"}>{word}{i < list.length - 1 ? " " : "\u201d"}</span>)}
          </span>
        </span>
        <span className="hero-demo-buttons">
          <button type="button" onClick={toggleSound} aria-label={sound ? "Turn the sound off" : "Turn the sound on"}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 6.700h2.200L8.600 3.900a.6.6 0 0 1 1 .5v9.200a.6.6 0 0 1-1 .5L5.200 11.300H3a.8.8 0 0 1-.8-.8v-3a.8.8 0 0 1 .8-.8z" />
              <path d={sound ? "M12 6.600a3.400 3.400 0 0 1 0 4.800M14 4.700a6 6 0 0 1 0 8.600" : "M12.200 7.200l3.600 3.600M15.800 7.200l-3.600 3.600"} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" onClick={toggle} aria-label={playing ? "Pause the video" : "Play the video"}>
            {playing ? (
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3" width="3" height="10" rx="1" /><rect x="9.5" y="3" width="3" height="10" rx="1" /></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.200v9.600a.6.6 0 0 0 .9.5l7.600-4.800a.6.6 0 0 0 0-1L5.900 2.700A.6.6 0 0 0 5 3.200z" /></svg>
            )}
          </button>
        </span>
      </figcaption>
      <div className="hero-demo-scenes">
        {SCENES.map(({ at, name }, i) => (
          <button key={name} type="button" aria-pressed={i === scene} onClick={() => jump(at)}>{name}</button>
        ))}
      </div>
      <p className="hero-demo-note">Real recording of the desktop app with a cloud model. The shop, sign-up and mail pages are samples. Waiting is cut out.</p>
    </figure>
  );
}

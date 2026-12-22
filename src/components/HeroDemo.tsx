"use client";

import { useEffect, useRef, useState } from "react";

/** Start of each scene in the video, in seconds, and what was said to SayDone in it. */
const SCENES = [
  { at: 0, app: "Chrome", said: "Open northlight.test in the browser" },
  { at: 2.9, app: "Chrome", said: "Fill in the contact form for Anna Berg" },
  { at: 6.8, app: "Your approval", said: "Press Send message" },
  { at: 13.2, app: "Word document", said: "Create an invoice: 3 hours of design at 40 euros" },
  { at: 18.05, app: "Excel table", said: "Create a budget: rent 500, food 300, transport 120" },
  { at: 22.45, app: "PDF file", said: "Convert the invoice to PDF and open it" },
];

export function HeroDemo() {
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string>();
  const [scene, setScene] = useState(2);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    setSrc(window.matchMedia("(max-width: 760px)").matches ? "/video/saydone-demo-phone.mp4" : "/video/saydone-demo.mp4");
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!src || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stoppedByPerson = false;
    const onClick = () => (stoppedByPerson = !el.paused);
    const button = el.parentElement?.parentElement?.querySelector("button");
    button?.addEventListener("click", onClick, true);
    // The video runs only while it is on the screen.
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) el.pause();
      else if (!stoppedByPerson) void el.play().catch(() => undefined);
    }, { threshold: 0.25 });
    seen.observe(el);
    return () => {
      seen.disconnect();
      button?.removeEventListener("click", onClick, true);
    };
  }, [src]);

  const onTime = () => {
    const now = video.current?.currentTime ?? 0;
    setScene(SCENES.findLastIndex((s) => now >= s.at));
  };
  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  };

  return (
    <figure className="hero-demo">
      <div className="hero-demo-screen">
        <picture>
          <source media="(max-width: 760px)" srcSet="/video/saydone-demo-phone.jpg" />
          <img src="/video/saydone-demo.jpg" alt="SayDone asks for approval before it sends a contact form in Chrome" />
        </picture>
        <video
          ref={video}
          src={src}
          muted
          loop
          playsInline
          preload="metadata"
          aria-label="Screen recording: SayDone fills in a web form, asks before sending it, then makes a Word invoice, an Excel budget and a PDF"
          onTimeUpdate={onTime}
          onPlay={() => setPlaying(true)}
          onPlaying={() => setStarted(true)}
          onPause={() => setPlaying(false)}
          className={started ? "started" : undefined}
        />
      </div>
      <figcaption>
        <span className="hero-demo-text">
          <span className="hero-demo-app">{SCENES[scene]?.app}</span>
          <span className="hero-demo-said">&ldquo;{SCENES[scene]?.said}&rdquo;</span>
        </span>
        <button type="button" onClick={toggle} aria-label={playing ? "Pause the video" : "Play the video"}>
          {playing ? (
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3" width="3" height="10" rx="1" /><rect x="9.5" y="3" width="3" height="10" rx="1" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.900 2.700A.6.6 0 0 0 5 3.200z" /></svg>
          )}
        </button>
      </figcaption>
      <p className="hero-demo-note">Real recording of the desktop app with a cloud model. Commands shortened, waiting cut out.</p>
    </figure>
  );
}

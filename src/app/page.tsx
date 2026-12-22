import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { HomeFaqSection } from "@/components/HomeFaqSection";
import { ModelPickerSection } from "@/components/ModelPickerSection";
import { MottoCanvas } from "@/components/MottoCanvas";
import { OrbitCoreSection } from "@/components/OrbitCoreSection";
import { LiveDemosSection } from "@/components/LiveDemosSection";
import { OrbitField } from "@/components/OrbitField";
import { HowItWorksSection } from "@/components/HowItWorksSection";
import { TierGlassBand } from "@/components/GlassArtSection";
import { SITE } from "@/data/site";
import { VoicePills } from "@/components/VoicePills";
import { COSMIC_VOICES } from "@/data/voices";
import { AppleIcon, GitHubIcon, PhoneIcon, ShieldIcon, WindowsIcon } from "@/components/Icons";

export default function HomePage() {
  return (
    <main>
      {/* ACT 1: MONUMENTAL HERO */}
      <section className="hero">
        <SiteHeader />

        <div className="wrap hero-top">
          <h1 className="hero-title">SayDone</h1>
          <p className="hero-sub">
            Voice operating layer for Mac, Windows &amp; Phone.
          </p>
          <div className="hero-actions">
            <Link href="/download" className="btn-white">
              Download Free ↗
            </Link>
            <a
              href={SITE.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost"
            >
              <GitHubIcon size={16} />
              <span>GitHub · MIT</span>
            </a>
          </div>
          <div style={{ marginTop: "16px" }}>
            <span className="meta-quiet hero-meta" style={{ flexWrap: "wrap", justifyContent: "center", gap: "10px 16px" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><AppleIcon size={13} /> macOS</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><WindowsIcon size={12} /> Windows</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><PhoneIcon size={13} /> Phone Remote</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><ShieldIcon size={13} /> 0 bytes telemetry</span>
            </span>
          </div>
        </div>

        <div className="sculpture-stage">
          <img
            src="/assets/hero-glass-sculpture.png"
            alt="Stacked prismatic smoked glass SayDone OS sculpture"
            className="sculpture-img"
          />
          <div className="voice-strip">
            <div className="wave" aria-hidden="true">
              <span style={{ height: "6px", opacity: 0.45 }} />
              <span style={{ height: "14px", opacity: 0.85 }} />
              <span style={{ height: "20px" }} />
              <span style={{ height: "11px", opacity: 0.75 }} />
              <span style={{ height: "17px" }} />
              <span style={{ height: "8px", opacity: 0.55 }} />
              <span style={{ height: "13px", opacity: 0.85 }} />
            </div>
            <span className="voice-cmd">
              &ldquo;Reply to Alex in Telegram with Q4.pdf&rdquo;
            </span>
            <Link href="/security" className="voice-confirm">
              Confirm
            </Link>
          </div>
        </div>
      </section>

      {/* ACT 2: MONUMENTAL 3D HALFTONE DOT-MATRIX (0.15) */}
      <section id="engine" className="dot-band">
        <div className="wrap dot-layout">
          <div className="dot-canvas-wrap">
            <MottoCanvas />
          </div>

          <div>
            <h2 className="editorial-statement">
              <em>Interrupt</em> mid-sentence. Never wait for a prompt.
            </h2>
            <p className="editorial-body">
              Local Silero VAD with acoustic echo cancellation pairs with our 4-tier
              background OS stack (Accessibility, UI Automation, Browser CDP, Shell &amp;
              Smart Vision) so SayDone acts quietly without stealing your cursor — and
              stops the instant you speak.
            </p>

            <div className="spec-list">
              <div className="spec-row">
                <span className="spec-val">&lt;150ms</span>
                <span className="spec-label">Full-duplex barge-in</span>
              </div>
              <div className="spec-row">
                <span className="spec-val">11 + Yours</span>
                <span className="spec-label">Cosmic voices &amp; 48 kHz clone</span>
              </div>
              <div className="spec-row">
                <span className="spec-val">4-Tier OS</span>
                <span className="spec-label">Zero cursor hijacking</span>
              </div>
              <div className="spec-row">
                <span className="spec-val">0 bytes</span>
                <span className="spec-label">Cloud telemetry</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ACT 3: SMOKED FROSTED GLASS BENTO */}
      <section id="glass" className="glass-band">
        <div className="wrap">
          <div className="glass-head">
            <h2 className="glass-h2">Built for every screen you touch.</h2>
          </div>

          <div className="bento-slabs">
            <Link href="/use-cases/phone-remote" className="slab s-7">
              <div>
                <h3 className="slab-title">Mac · Windows · E2EE Phone Remote</h3>
                <p className="slab-desc">
                  Native control across macOS (.dmg) and Windows (.exe), plus
                  saydone.run/app for iPhone &amp; Android (.apk). Speak from anywhere —
                  your computer executes locally and reports back by voice.
                </p>
              </div>
              <div className="slab-foot">
                <span>macOS .dmg · Windows .exe · saydone.run/app</span>
                <span>Explore →</span>
              </div>
            </Link>

            <Link href="/voices" className="slab s-5">
              <div>
                <h3 className="slab-title">10 Cosmic Voices + Your Clone</h3>
                <p className="slab-desc">
                  Studio-mastered 48 kHz voices — Lyra, Nova, Vega, Astra, Kael,
                  Orion, Zenith, Atlas, Kronos, Solon — plus Polite, Direct,
                  or Unfiltered tone control.
                </p>
              </div>
              <div className="slab-foot">
                <span>Audition all 10 voices</span>
                <span>Listen →</span>
              </div>
            </Link>

            <Link href="/use-cases/messengers" className="slab s-5">
              <div>
                <h3 className="slab-title">Messengers, Safely</h3>
                <p className="slab-desc">
                  WhatsApp, Telegram, Viber, iMessage, Slack, and Discord. Locked to
                  the verified Chat-Header before typing and read aloud at the
                  Hardware Safety Gate before sending.
                </p>
              </div>
              <div className="slab-foot">
                <span>Chat-Header Lock · Esc × 2 Kill</span>
                <span>Security →</span>
              </div>
            </Link>

            <Link href="/docs" className="slab s-7">
              <div>
                <h3 className="slab-title">Parallel Tasks, Screen Watcher &amp; Show Once</h3>
                <p className="slab-desc">
                  Run multiple background workflows simultaneously. Tell SayDone
                  &ldquo;Notify me out loud when the build finishes or Alex replies,&rdquo;
                  or record any click sequence once to turn it into a voice macro or
                  local SQLite cron routine.
                </p>
              </div>
              <div className="slab-foot">
                <span>Screen Watcher · Show Once Macros · Local Cron</span>
                <span>Read Docs →</span>
              </div>
            </Link>

            <Link href="/use-cases/local-ollama-voice-ai" className="slab s-7">
              <div>
                <h3 className="slab-title">Any Model. Even $0 Local Offline.</h3>
                <p className="slab-desc">
                  Bring OpenAI, Anthropic Claude, xAI Grok, Google Gemini, or
                  DeepSeek — or run 100% offline at $0/month on your own hardware with
                  Ollama or LM Studio and private on-disk SQLite memory.
                </p>
              </div>
              <div className="slab-foot">
                <span>OpenAI · Claude · Grok · Gemini · DeepSeek · Ollama</span>
                <span>Offline Mode →</span>
              </div>
            </Link>

            <Link href="/docs" className="slab s-5">
              <div>
                <h3 className="slab-title">4-Tier Native OS Layer.</h3>
                <p className="slab-desc">
                  Accessibility and UI Automation first, then background browser CDP,
                  local shell, and Smart Vision only as a fallback — so SayDone acts
                  fast on macOS and Windows without ever taking your cursor.
                </p>
              </div>
              <div className="slab-foot">
                <span>Accessibility, browser, shell and vision</span>
                <span>Architecture →</span>
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section className="home-voices" aria-labelledby="home-voices-title">
        <div className="wrap">
          <span className="eyebrow">Cosmic voices in English and Russian</span>
          <h2 id="home-voices-title" className="section-h2">Two of our ten voices. Tap to listen.</h2>
          <VoicePills describe={false} voices={COSMIC_VOICES.filter((v) => v.slug === "nova" || v.slug === "orion")} />
          <div className="home-voices-cta">
            <Link href="/voices" className="btn-ghost">Hear all 10 voices →</Link>
          </div>
        </div>
      </section>

      <TierGlassBand />

      <OrbitCoreSection />

      <div className="orbit-field">
        <OrbitField />
      <LiveDemosSection />

      {/* ACT 4: PLATINUM-WHITE STUDIO EDITORIAL INTERLUDE */}
      <section className="platinum-band">
        <div className="wrap">
          <div className="plat-top">
            <div className="plat-word">SayDone</div>
            <div className="plat-right">
              <span className="prism-tag">v0.1 open preview, MIT licence</span>
              <span className="plat-caption">
                One voice layer across every desktop workflow.
              </span>
            </div>
          </div>

          <div className="flow-cols">
            <div className="flow-col">
              <h3>Speak</h3>
              <p>
                Talk hands-free on your desktop or from Phone Remote. Local Silero VAD
                with echo cancellation lets you cut in mid-sentence in under 150ms
                without touching a key.
              </p>
            </div>
            <div className="flow-col">
              <h3>Operate</h3>
              <p>
                Uses native Accessibility trees (macOS AX / Windows UIA), Browser CDP,
                and local Shell first — acting quietly in parallel background threads
                without stealing your mouse.
              </p>
            </div>
            <div className="flow-col">
              <h3>Verify</h3>
              <p>
                Masks passwords at the OS level and pauses at the Hardware Safety Gate
                before sending messages, deleting files, or touching payments. One word
                confirms; double-Esc aborts.
              </p>
            </div>
          </div>
        </div>
      </section>

      <HowItWorksSection />

      <ModelPickerSection />

      <HomeFaqSection />

      {/* ACT 5: DARK PRISMATIC ARCHITECTURAL FOOTER */}
      <SiteFooter />
      </div>
    </main>
  );
}
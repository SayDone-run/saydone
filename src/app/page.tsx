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
import { Soon } from "@/components/Soon";
import { VoicePills } from "@/components/VoicePills";
import { COSMIC_VOICES, VOICE_LANGS } from "@/data/voices";
import { AppleIcon, GitHubIcon, ShieldIcon, WindowsIcon } from "@/components/Icons";

export default function HomePage() {
  return (
    <main>
      {/* ACT 1: MONUMENTAL HERO */}
      <section className="hero">
        <SiteHeader />

        <div className="wrap hero-top">
          <h1 className="hero-title">SayDone</h1>
          <p className="hero-sub">
            Voice operating layer for Mac, Windows &amp; Linux.
          </p>
          <div className="hero-actions">
            <Link href="/download" className="btn-white">
              Get SayDone Free ↗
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
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}>Linux</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><ShieldIcon size={13} /> No analytics code</span>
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
              &ldquo;Fill in the contact form and send it&rdquo;
            </span>
            <Link href="/security" className="voice-confirm">
              Confirm
            </Link>
          </div>
        </div>
      </section>

      {/* ACT 2: MONUMENTAL 3D HALFTONE DOT-MATRIX (v0.1) */}
      <section id="engine" className="dot-band">
        <div className="wrap dot-layout">
          <div className="dot-canvas-wrap">
            <MottoCanvas />
          </div>

          <div>
            <h2 className="editorial-statement">
              Say it. <em>Approve</em> it. Done.
            </h2>
            <p className="editorial-body">
              SayDone reads web pages by their structure, so in Chrome it clicks,
              types and scrolls without moving your mouse, and it stops for your
              approval before anything is sent, deleted or paid. Native-app control,
              Smart Screen Vision and interrupting by voice are coming soon.
            </p>

            <div className="spec-list">
              <div className="spec-row">
                <span className="spec-val">Chrome</span>
                <span className="spec-label">Open, read, click, type, scroll, tabs</span>
              </div>
              <div className="spec-row">
                <span className="spec-val">Voices</span>
                <span className="spec-label">System voice today, 18 new voices coming</span>
              </div>
              <div className="spec-row">
                <span className="spec-val">Confirm</span>
                <span className="spec-label">Before send, delete or pay</span>
              </div>
              <div className="spec-row">
                <span className="spec-val">No server</span>
                <span className="spec-label">No analytics code, no SayDone cloud</span>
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
                <h3 className="slab-title">Mac · Windows · Linux</h3>
                <p className="slab-desc">
                  One desktop app for macOS, Windows and Linux. Your computer does
                  the work and reports back by voice. Installers for Windows
                  and Linux are ready; macOS and Android are coming soon.
                </p>
              </div>
              <div className="slab-foot">
                <span>Windows and Linux installers</span>
                <span>Explore →</span>
              </div>
            </Link>

            <Link href="/voices" className="slab s-5">
              <div>
                <h3 className="slab-title">18 New Voices</h3>
                <p className="slab-desc">
                  Eight women and ten men, each with a normal voice, emotion and a
                  whisper. Listen here now; they are coming to the desktop app.
                  Polite, Direct or Unfiltered tone. Voice clone coming soon.
                </p>
              </div>
              <div className="slab-foot">
                <span>Audition all 18 voices</span>
                <span>Listen →</span>
              </div>
            </Link>

            <Link href="/use-cases/messengers" className="slab s-5">
              <div>
                <h3 className="slab-title">Messengers, Safely<Soon id="messengers" /></h3>
                <p className="slab-desc">
                  Planned for WhatsApp, Telegram, Viber, Slack and Discord: lock to
                  the verified chat header before typing and confirm before
                  sending. Not available yet.
                </p>
              </div>
              <div className="slab-foot">
                <span>Chat-Header Lock<Soon id="messengers" /></span>
                <span>Security →</span>
              </div>
            </Link>

            <Link href="/docs" className="slab s-7">
              <div>
                <h3 className="slab-title">Parallel Tasks, Screen Watcher &amp; Show Once<Soon id="screenWatcher" /></h3>
                <p className="slab-desc">
                  Planned: run several tasks at once, say &ldquo;Tell me when the
                  build finishes,&rdquo; or show a click sequence once and replay it
                  by voice or on a schedule. Not available yet.
                </p>
              </div>
              <div className="slab-foot">
                <span>Screen Watcher · Show Once · Schedules<Soon id="showOnce" /></span>
                <span>Read Docs →</span>
              </div>
            </Link>

            <Link href="/use-cases/local-ollama-voice-ai" className="slab s-7">
              <div>
                <h3 className="slab-title">Your Model. Even Free and Local.</h3>
                <p className="slab-desc">
                  Supports Ollama and LM Studio on your computer, free tiers from
                  Gemini, Groq, OpenRouter and GitHub Models, or your own OpenAI,
                  Claude or xAI Grok key. Tested end to end with the free Gemini tier.
                </p>
              </div>
              <div className="slab-foot">
                <span>Ollama · LM Studio · Gemini · Groq · OpenAI · Claude · Grok</span>
                <span>Local models →</span>
              </div>
            </Link>

            <Link href="/docs" className="slab s-5">
              <div>
                <h3 className="slab-title">4-Tier Native OS Layer.</h3>
                <p className="slab-desc">
                  Browser page structure and local system tools work today.
                  Accessibility / UI Automation for native apps and Smart Vision as
                  a fallback are coming soon.
                </p>
              </div>
              <div className="slab-foot">
                <span>Browser and shell today · native apps soon</span>
                <span>Architecture →</span>
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section className="home-voices" aria-labelledby="home-voices-title">
        <div className="wrap">
          <span className="eyebrow">New voices in {VOICE_LANGS.length} languages</span>
          <h2 id="home-voices-title" className="section-h2">Two of our 18 voices. Tap to listen.</h2>
          <VoicePills describe={false} voices={COSMIC_VOICES.filter((v) => v.slug === "mira" || v.slug === "sirius")} />
          <div className="home-voices-cta">
            <Link href="/voices" className="btn-ghost">Hear all 18 voices →</Link>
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
                Say what you need on your desktop and hear the answer out loud.
                Interrupting by voice and a wake word are coming soon.
              </p>
            </div>
            <div className="flow-col">
              <h3>Operate</h3>
              <p>
                Works in Chrome through the page structure, opens and focuses apps,
                and lists, searches and organizes your files. Native-app clicks are
                coming soon.
              </p>
            </div>
            <div className="flow-col">
              <h3>Verify</h3>
              <p>
                Refuses password, PIN and 2FA fields, blocks banking and wallet
                sites, and pauses for your approval before sending, deleting or
                paying. Cancel means nothing changes.
              </p>
            </div>
          </div>
        </div>
      </section>

      <HowItWorksSection />
      </div>

      <ModelPickerSection />

      <HomeFaqSection />

      {/* ACT 5: DARK PRISMATIC ARCHITECTURAL FOOTER */}
      <SiteFooter />
    </main>
  );
}
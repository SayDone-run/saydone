import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { GitHubIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Changelog & Roadmap — SayDone",
  description:
    "Track SayDone releases: the v0.1 open preview with Chrome control, Confirm Guard and sensitive-site blocking, and what is coming soon.",
  alternates: { canonical: `${SITE.url}/changelog` },
};

export default function ChangelogPage() {
  return (
    <main>
      <SiteHeader bordered />
      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Changelog and releases</span>
          <h1 className="page-title">Shipping in clean, verifiable stages.</h1>
          <p className="page-lead">Releases will be tagged on GitHub Releases with SHA-256 checksums. Public installers are coming soon.</p>
          <div style={{ marginTop: "24px" }}>
            <a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
              <GitHubIcon size={16} /><span>GitHub Releases ↗</span>
            </a>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <div className="faq-list">
            <article className="faq-item">
              <div>
                <div className="meta-quiet">v0.1.0 open preview, December 2026 · source on GitHub, installers coming soon</div>
                <h2 className="faq-q" style={{ marginTop: "8px" }}>Chrome Control, Confirm Guard &amp; Sensitive-Site Blocking</h2>
              </div>
              <div className="faq-a">
                <p>Desktop app for macOS, Windows and Linux: Chrome control through the page structure (open, read, click, type, scroll, tabs) in a separate persistent browser profile with a Clear data button; multi-step commands, tested end to end on Linux with the free Gemini tier; confirmation before send, delete or pay, with resume; blocking of banking, wallet, payment, password and 2FA pages and fields; opening and focusing apps, clipboard, notifications; listing, searching and organizing local files; spoken replies through the system voice, or 10 cosmic voices with your own OpenAI key; Polite, Direct and Unfiltered tone; support for Ollama, LM Studio, Groq, Gemini, OpenRouter, GitHub Models, OpenAI, Claude, xAI Grok and custom URLs.</p>
              </div>
            </article>
            <article className="faq-item">
              <div>
                <div className="meta-quiet">Coming soon</div>
                <h2 className="faq-q" style={{ marginTop: "8px" }}>Native Apps, Screen Vision, Voice &amp; Installers</h2>
              </div>
              <div className="faq-a">
                <p>In progress: public installers for macOS, Windows and Linux with checksums; clicking and typing in native apps (Accessibility / UI Automation); Smart Screen Vision; messenger sending with Chat-Header Lock; interrupting by voice (Silero VAD); bundled offline speech recognition; wake word; double-Esc stop; Show Once macros; Screen Watcher; parallel tasks; scheduled routines; voice clone; Android app and Drive Mode.</p>
              </div>
            </article>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { GitHubIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Changelog & Roadmap — SayDone",
  description:
    "Track SayDone releases, v0.1 desktop milestones (macOS .dmg, Windows .exe), 11 cosmic voices, and Phone Remote (app.saydone.run).",
  alternates: { canonical: `${SITE.url}/changelog` },
};

export default function ChangelogPage() {
  return (
    <main>
      <SiteHeader bordered />
      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">CHANGELOG · RELEASES</span>
          <h1 className="page-title">Shipping in clean, verifiable stages.</h1>
          <p className="page-lead">Every release is tagged on GitHub Releases with signed SHA-256 manifests.</p>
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
                <div className="meta-quiet">v0.1.0-preview · DECEMBER 2026</div>
                <h2 className="faq-q" style={{ marginTop: "8px" }}>Desktop Core, 11 Cosmic Voices &amp; Safety Gate</h2>
              </div>
              <div className="faq-a">
                <p>Initial public preview architecture for macOS (.dmg) and Windows (.exe): 4-tier background OS control (AXUIElement / UIA + CDP + Shell + Smart Vision), local Silero VAD with &lt;150ms full-duplex barge-in, 11 cosmic voices mastered at 48 kHz (Lyra, Nova, Vega, Astra, Kael, Orion, Zenith, Vektor, Atlas, Kronos, Solon), Chat-Header Lock for 6 messengers, Hardware Safety Gate with Esc×2 Kill Switch, and multi-model support including local Ollama.</p>
              </div>
            </article>
            <article className="faq-item">
              <div>
                <div className="meta-quiet">v0.2.0 · NEXT MILESTONE</div>
                <h2 className="faq-q" style={{ marginTop: "8px" }}>Phone Remote (app.saydone.run) &amp; Show Once Macros</h2>
              </div>
              <div className="faq-a">
                <p>End-to-end encrypted Phone Remote PWA and Android .apk with instant QR pairing, Show Once semantic macro recording stored in local SQLite, local cron routines, and multi-region Screen Watcher triggers.</p>
              </div>
            </article>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
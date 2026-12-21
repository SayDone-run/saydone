import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/data/site";

export const metadata: Metadata = {
  title: "SayDone vs Freefall — Architecture, OS & Privacy Comparison",
  description:
    "Side-by-side technical comparison of SayDone vs Freefall across macOS & Windows support, 4-tier background OS control, <150ms barge-in, Phone Remote, messengers, 11 cosmic voices, offline Ollama, and MIT open-source licensing.",
  alternates: { canonical: `${SITE.url}/compare/saydone-vs-freefall` },
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
    { "@type": "ListItem", position: 2, name: "Compare", item: `${SITE.url}/compare/saydone-vs-freefall` },
    { "@type": "ListItem", position: 3, name: "SayDone vs Freefall", item: `${SITE.url}/compare/saydone-vs-freefall` },
  ],
};

const ROWS = [
  { feature: "Operating Systems", saydone: "macOS (.dmg), Windows (.exe), iPhone/Web PWA (app.saydone.run), Android (.apk)", other: "macOS-first / single-desktop focus" },
  { feature: "Background OS Control", saydone: "4-Tier stack: Native AX / UIA + Browser CDP + Shell + Smart Vision fallback (zero cursor hijacking)", other: "Screen/cursor-dependent automation" },
  { feature: "Full-Duplex Barge-In", saydone: "<150ms local Silero VAD + acoustic echo cancellation (interrupt mid-sentence)", other: "Push-to-talk or slower cloud turn-taking" },
  { feature: "Parallel Tasks & Screen Watcher", saydone: "Run multiple background tasks simultaneously + spoken alerts when builds/messages/charts trigger", other: "Single foreground task at a time" },
  { feature: "Messengers Safety", saydone: "WhatsApp, Telegram, Viber, iMessage, Slack, Discord with Chat-Header Lock + spoken read-back", other: "No native Chat-Header Lock guard" },
  { feature: "Phone Remote", saydone: "Built-in E2EE Phone Remote (app.saydone.run + Android .apk) with instant QR pairing", other: "Not included" },
  { feature: "Voice Macros & Schedules", saydone: "Show Once semantic macro recorder + local SQLite cron routines", other: "Manual prompt repetition" },
  { feature: "Voices & Character", saydone: "11 original 48 kHz cosmic voices + local custom voice clone + Polite / Direct / Unfiltered modes", other: "Standard provider TTS voices" },
  { feature: "AI Model Freedom", saydone: "OpenAI, Claude, Grok, Gemini, DeepSeek, or 100% offline Ollama / LM Studio ($0/mo)", other: "Locked to hosted provider stack" },
  { feature: "Privacy & Telemetry", saydone: "0 bytes telemetry, OS-level password masking, Hardware Safety Gate (Esc×2 Kill Switch)", other: "Cloud-mediated telemetry / transcripts" },
  { feature: "License & Pricing", saydone: "MIT Open Source · Free forever (bring your own key or $0 local Ollama)", other: "Proprietary / subscription-gated" },
];

export default function ComparePage() {
  return (
    <main>
      <JsonLd data={breadcrumbJsonLd} />
      <SiteHeader bordered active="compare" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">ARCHITECTURE COMPARISON</span>
          <h1 className="page-title">SayDone vs Freefall.</h1>
          <p className="page-lead">
            A direct, factual breakdown of how SayDone&apos;s cross-platform, 4-tier
            background OS architecture compares against single-OS desktop voice tools.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="compare-table-wrap">
            <table className="compare-table">
              <thead>
                <tr>
                  <th style={{ width: "22%" }}>Capability</th>
                  <th style={{ width: "44%" }}>SayDone (MIT Open Source)</th>
                  <th style={{ width: "34%" }}>Freefall / Single-OS Tools</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td>{row.feature}</td>
                    <td>{row.saydone}</td>
                    <td>{row.other}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: "40px", display: "flex", gap: "16px", flexWrap: "wrap" }}>
            <Link href="/download" className="btn-white">Download SayDone Free →</Link>
            <Link href="/voices" className="btn-ghost">Audition 11 Cosmic Voices</Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
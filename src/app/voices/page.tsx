import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { VoiceGallery } from "@/components/VoiceGallery";
import { SITE } from "@/data/site";

export const metadata: Metadata = {
  title: "10 Cosmic Voices & Tone Control",
  description:
    "Audition all 10 original SayDone cosmic voices (Lyra, Nova, Vega, Astra, Kael, Orion, Zenith, Atlas, Kronos, Solon) plus Polite/Direct/Unfiltered tone control. In the app they use your own OpenAI key; voice cloning is coming soon.",
  alternates: { canonical: `${SITE.url}/voices` },
};

export default function VoicesPage() {
  return (
    <main>
      <SiteHeader bordered active="voices" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Audio architecture with 10 cosmic voices</span>
          <h1 className="page-title">Voices engineered from scratch.</h1>
          <p className="page-lead">
            Ten cosmic voices, 4 female and 6 male, with Polite, Direct and
            Unfiltered tone. In the desktop app they use your own OpenAI key;
            without a key, SayDone answers through your system voice.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <VoiceGallery />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <article className="panel">
              <div>
                <span className="eyebrow">Custom voice clone · Coming soon</span>
                <h2 className="panel-title">Your Own Voice</h2>
                <p className="panel-body">
                  Planned: record a short sample on your computer and SayDone will
                  build a private voice profile stored on your disk. Not available
                  yet.
                </p>
              </div>
              <div className="meta-quiet">Coming soon</div>
            </article>

            <article className="panel">
              <div>
                <span className="eyebrow">Interrupt by voice · Coming soon</span>
                <h2 className="panel-title">Talk Over SayDone</h2>
                <p className="panel-body">
                  Planned: start speaking while SayDone is talking and it stops to
                  listen, using local voice activity detection. Today, replies play
                  to the end.
                </p>
              </div>
              <Link href="/docs" className="btn-ghost" style={{ width: "fit-content" }}>
                Voice setup in Docs →
              </Link>
            </article>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
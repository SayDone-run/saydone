import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { VoiceGallery } from "@/components/VoiceGallery";
import { SITE } from "@/data/site";

export const metadata: Metadata = {
  title: "10 Next-Gen Cosmic Voices & Custom 48 kHz Voice Clone",
  description:
    "Audition all 10 original SayDone cosmic voices (Lyra, Nova, Vega, Astra, Kael, Orion, Zenith, Atlas, Kronos, Solon) mastered at 48 kHz, plus Polite/Direct/Unfiltered tone control and local voice cloning.",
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
            Ten original next-generation cosmic voices — 4 female, 6 male —
            mastered to 48 kHz studio clarity. Zero robotic artifacts, instant
            character switching, and local custom voice cloning.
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
                <span className="eyebrow">Custom voice clone</span>
                <h2 className="panel-title">Your Own Voice, Mastered at 48 kHz</h2>
                <p className="panel-body">
                  Record a 20-second sample locally on your Mac or PC. SayDone builds
                  a private voice profile on-disk using open-source neural speech
                  restoration and studio mastering — your voice print never leaves
                  your machine.
                </p>
              </div>
              <div className="meta-quiet">Stored locally on disk, never uploaded</div>
            </article>

            <article className="panel">
              <div>
                <span className="eyebrow">Full-duplex audio</span>
                <h2 className="panel-title">Barge-In Under 150 Milliseconds</h2>
                <p className="panel-body">
                  Acoustic echo cancellation separates SayDone&apos;s speaker output
                  from your microphone in real time. Speak over any voice mid-sentence
                  and playback stops instantaneously.
                </p>
              </div>
              <Link href="/docs" className="btn-ghost" style={{ width: "fit-content" }}>
                Configure Audio &amp; Voices →
              </Link>
            </article>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
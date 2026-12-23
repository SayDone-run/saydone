import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { VoiceGallery } from "@/components/VoiceGallery";
import { SITE } from "@/data/site";
import { VOICE_LANGS } from "@/data/voices";

export const metadata: Metadata = {
  title: "18 AI Voices with Emotion & Whisper",
  description:
    `Listen to 18 AI-generated SayDone voices in ${VOICE_LANGS.length} languages: Mira, Stella, Kira, Aurora, Elara, Selena, Diana, Carina, Leo, Max, Rigel, Orpheus, Sirius, Altair, Draco, Regulus, Antares and Perseus. In English and Russian each one speaks normally, with emotion and in a whisper.`,
  alternates: { canonical: `${SITE.url}/voices` },
};

export default function VoicesPage() {
  return (
    <main>
      <SiteHeader bordered active="voices" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">18 voices · {VOICE_LANGS.length} languages</span>
          <h1 className="page-title">Voices engineered from scratch.</h1>
          <p className="page-lead">
            Eight women and ten men, from a cheeky girl to a trailer bass. Every
            preview changes tone: normal, emotional, then quiet. The voices are
            coming to the desktop app; today it answers through your system
            voice, or an OpenAI voice with your own key.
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
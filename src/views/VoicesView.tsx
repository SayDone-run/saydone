import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { VoiceGallery } from "@/components/VoiceGallery";
import { COSMIC_VOICES, VOICE_LANGS } from "@/data/voices";
import { localePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import type { ViewProps } from "./types";

const PATH = "voices";

/** Search and sharing tags of the Voices page in one language. */
export function voicesMeta(locale: Locale): Metadata {
  const t = getDict(locale).voices;
  return pageMeta(locale, {
    title: t.metaTitle,
    description: fmt(t.metaDescription, { count: VOICE_LANGS.length }),
    path: PATH,
  });
}

export function VoicesView({ locale, dict }: ViewProps) {
  const t = dict.voices;
  return (
    <main>
      <SiteHeader locale={locale} dict={dict} path={PATH} bordered active="voices" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{fmt(t.eyebrow, { count: VOICE_LANGS.length })}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{t.lead}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <VoiceGallery
            voices={COSMIC_VOICES}
            t={{
              note: t.note,
              tone: t.tone,
              previewLanguage: t.previewLanguage,
              previewLanguageAria: t.previewLanguageAria,
              listAria: t.listAria,
              previewLanguages: t.previewLanguages,
              playAria: t.playAria,
              pauseAria: t.pauseAria,
              bestFor: t.bestFor,
            }}
          />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <article className="panel">
              <div>
                <span className="eyebrow">{t.clone.eyebrow}</span>
                <h2 className="panel-title">{t.clone.title}</h2>
                <p className="panel-body">{t.clone.body}</p>
              </div>
              <div className="meta-quiet">{t.clone.status}</div>
            </article>

            <article className="panel">
              <div>
                <span className="eyebrow">{t.interrupt.eyebrow}</span>
                <h2 className="panel-title">{t.interrupt.title}</h2>
                <p className="panel-body">{t.interrupt.body}</p>
              </div>
              <Link href={localePath(locale, "docs")} className="btn-ghost" style={{ width: "fit-content" }}>
                {t.interrupt.link}
              </Link>
            </article>
          </div>
        </div>
      </section>

      <SiteFooter locale={locale} dict={dict} path={PATH} />
    </main>
  );
}

import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
/* eslint-disable @next/next/no-img-element */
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
import { localePath } from "@/i18n/config";
import { fmt, rich } from "@/i18n/format";
import type { ViewProps } from "./types";

const PATH = "";

/** Search and sharing tags of the home page in one language. */
export function homeMeta(locale: Locale): Metadata {
  const meta = getDict(locale).meta;
  return pageMeta(locale, { title: meta.siteTitle, description: meta.description, path: PATH, absoluteTitle: true });
}

export function HomeView({ locale, dict }: ViewProps) {
  const t = dict.home;
  const soon = dict.common.soon;
  const to = (page: string) => localePath(locale, page);
  const g = t.glass;
  return (
    <main>
      {/* ACT 1: MONUMENTAL HERO */}
      <section className="hero">
        <SiteHeader locale={locale} dict={dict} path={PATH} />

        <div className="wrap hero-top">
          <h1 className="hero-title">SayDone</h1>
          <p className="hero-sub">{t.hero.sub}</p>
          <p className="hero-lead">{t.hero.lead}</p>
          <div className="hero-actions">
            <Link href={to("download")} className="btn-white">
              {t.hero.cta}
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
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><AppleIcon size={13} /> macOS <span className="hero-soon">{t.hero.soonMark}</span></span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><WindowsIcon size={12} /> Windows</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}>Linux</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", whiteSpace: "nowrap" }}><ShieldIcon size={13} /> {t.hero.noAnalytics}</span>
            </span>
          </div>
        </div>

        <div className="sculpture-stage">
          <img
            src="/assets/hero-glass-sculpture.png"
            alt={t.hero.sculptureAlt}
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
            <span className="voice-cmd">{t.hero.voiceCommand}</span>
            <Link href={to("security")} className="voice-confirm">
              {t.hero.confirm}
            </Link>
          </div>
        </div>
      </section>

      {/* ACT 2: MONUMENTAL 3D HALFTONE DOT-MATRIX (v0.1) */}
      <section id="engine" className="dot-band">
        <div className="wrap dot-layout">
          <div className="dot-canvas-wrap">
            <MottoCanvas label={t.engine.canvasLabel} />
          </div>

          <div>
            <h2 className="editorial-statement">
              {rich(t.engine.statement, { approve: <em>{t.engine.statementApprove}</em> })}
            </h2>
            <p className="editorial-body">{t.engine.body}</p>

            <div className="spec-list">
              {t.engine.specs.map((s, i) => (
                <div className="spec-row" key={i}>
                  <span className="spec-val">{s.value}</span>
                  <span className="spec-label">{s.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ACT 3: SMOKED FROSTED GLASS BENTO */}
      <section id="glass" className="glass-band">
        <div className="wrap">
          <div className="glass-head">
            <h2 className="glass-h2">{g.title}</h2>
          </div>

          <div className="bento-slabs">
            <Link href={to("use-cases/phone-remote")} className="slab s-7">
              <div>
                <h3 className="slab-title">{g.platforms.title}</h3>
                <p className="slab-desc">{g.platforms.desc}</p>
              </div>
              <div className="slab-foot">
                <span>{g.platforms.foot}</span>
                <span>{g.platforms.cta}</span>
              </div>
            </Link>

            <Link href={to("voices")} className="slab s-5">
              <div>
                <h3 className="slab-title">{g.voices.title}</h3>
                <p className="slab-desc">{g.voices.desc}</p>
              </div>
              <div className="slab-foot">
                <span>{g.voices.foot}</span>
                <span>{g.voices.cta}</span>
              </div>
            </Link>

            <Link href={to("use-cases/messengers")} className="slab s-5">
              <div>
                <h3 className="slab-title">{g.messengers.title}<Soon id="messengers" label={soon} /></h3>
                <p className="slab-desc">{g.messengers.desc}</p>
              </div>
              <div className="slab-foot">
                <span>{g.messengers.foot}<Soon id="messengers" label={soon} /></span>
                <span>{g.messengers.cta}</span>
              </div>
            </Link>

            <Link href={to("docs")} className="slab s-7">
              <div>
                <h3 className="slab-title">{g.workflows.title}<Soon id="screenWatcher" label={soon} /></h3>
                <p className="slab-desc">{g.workflows.desc}</p>
              </div>
              <div className="slab-foot">
                <span>{g.workflows.foot}<Soon id="showOnce" label={soon} /></span>
                <span>{g.workflows.cta}</span>
              </div>
            </Link>

            <Link href={to("use-cases/local-ollama-voice-ai")} className="slab s-7">
              <div>
                <h3 className="slab-title">{g.models.title}</h3>
                <p className="slab-desc">{g.models.desc}</p>
              </div>
              <div className="slab-foot">
                <span>{g.models.foot}</span>
                <span>{g.models.cta}</span>
              </div>
            </Link>

            <Link href={to("docs")} className="slab s-5">
              <div>
                <h3 className="slab-title">{g.layers.title}</h3>
                <p className="slab-desc">{g.layers.desc}</p>
              </div>
              <div className="slab-foot">
                <span>{g.layers.foot}</span>
                <span>{g.layers.cta}</span>
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section className="home-voices" aria-labelledby="home-voices-title">
        <div className="wrap">
          <span className="eyebrow">{fmt(t.voices.eyebrow, { count: VOICE_LANGS.length })}</span>
          <h2 id="home-voices-title" className="section-h2">{t.voices.title}</h2>
          <VoicePills
            describe={false}
            voices={COSMIC_VOICES.filter((v) => v.slug === "mira" || v.slug === "sirius")}
            t={{
              previewLanguage: dict.voices.previewLanguage,
              previewLanguageAria: dict.voices.previewLanguageAria,
              listAria: dict.voices.listAria,
              previewLanguages: dict.voices.previewLanguages,
              playAria: dict.voices.playAria,
              pauseAria: dict.voices.pauseAria,
              bestFor: dict.voices.bestFor,
            }}
          />
          <div className="home-voices-cta">
            <Link href={to("voices")} className="btn-ghost">{t.voices.cta}</Link>
          </div>
        </div>
      </section>

      <TierGlassBand dict={dict} />

      <OrbitCoreSection t={t.orbit} />

      <div className="orbit-field">
        <OrbitField />
      <LiveDemosSection t={t.demos} />

      {/* ACT 4: PLATINUM-WHITE STUDIO EDITORIAL INTERLUDE */}
      <section className="platinum-band">
        <div className="wrap">
          <div className="plat-top">
            <div className="plat-word">SayDone</div>
            <div className="plat-right">
              <span className="prism-tag">{t.platinum.tag}</span>
              <span className="plat-caption">{t.platinum.caption}</span>
            </div>
          </div>

          <div className="flow-cols">
            {t.platinum.columns.map((col, i) => (
              <div className="flow-col" key={i}>
                <h3>{col.title}</h3>
                <p>{col.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <HowItWorksSection dict={dict} />
      </div>

      <ModelPickerSection t={t.models} />

      <HomeFaqSection locale={locale} dict={dict} />

      {/* ACT 5: DARK PRISMATIC ARCHITECTURAL FOOTER */}
      <SiteFooter locale={locale} dict={dict} path={PATH} />
    </main>
  );
}

import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/data/site";
import { DOCS_CODE, PROVIDER_PRESETS } from "@/data/docs";
import { AVAILABLE_FEATURES, SOON_FEATURES, isAvailable } from "@/data/features";
import { localeInfo, localePath } from "@/i18n/config";
import { fmt, rich } from "@/i18n/format";
import type { ViewProps } from "./types";

const PATH = "docs";
const underline = { textDecoration: "underline" } as const;

/** Search and sharing tags of this page in one language. */
export function docsMeta(locale: Locale): Metadata {
  const t = getDict(locale).docs;
  return pageMeta(locale, { title: t.metaTitle, description: t.metaDescription, path: PATH });
}

export function DocsView({ locale, dict }: ViewProps) {
  const t = dict.docs;
  const soon = dict.common.soon;
  const installers = isAvailable("installers");
  const step = (n: number) => fmt(dict.common.stepLabel, { n });
  const q = t.quickStart;
  const ins = t.install;

  const howToJsonLd = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: t.howTo.name,
    inLanguage: localeInfo(locale).htmlLang,
    step: t.howTo.steps.map((s) => ({ "@type": "HowToStep", name: s.name, text: s.text })),
  };

  const windowsValues = {
    file: <code>{DOCS_CODE.windowsFile}</code>,
    moreInfo: <strong>{ins.windowsMoreInfo}</strong>,
    runAnyway: <strong>{ins.windowsRunAnyway}</strong>,
    shortcut: <code>{DOCS_CODE.shortcut}</code>,
  };
  /** The value of {command} or {file} in each step of a list, in the order of the list in the dictionary. */
  const debValues = [
    { file: <code>{DOCS_CODE.debFile}</code> },
    { command: <code>{DOCS_CODE.debInstall}</code> },
    { command: <code>{DOCS_CODE.debTools}</code> },
    {},
  ];
  const otherValues = [
    {},
    { command: <code>{DOCS_CODE.appImageChmod}</code> },
    { command: <code>{DOCS_CODE.appImageRun}</code>, package: <code>{DOCS_CODE.fusePackage}</code> },
  ];
  const firstValues = { command: <code>{DOCS_CODE.whisper}</code> };

  return (
    <main>
      <JsonLd data={howToJsonLd} />
      <SiteHeader locale={locale} dict={dict} path={PATH} bordered active="docs" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{t.lead}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{q.eyebrow}</span>
          <h2 className="section-h2">{q.title}</h2>
          <div className="grid-2" style={{ marginTop: "32px" }}>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>{step(1)}</div><h3 className="panel-title">{q.getTitle}</h3><p className="panel-body">{installers
              ? rich(q.getBodyReady, { link: <Link href={localePath(locale, "download")} style={underline}>{q.getLink}</Link> })
              : rich(q.getBodySoon, { link: <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" style={underline}>GitHub</a> })}</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>{step(2)}</div><h3 className="panel-title">{q.modelTitle}</h3><p className="panel-body">{rich(q.modelBody, { ollama: <strong>Ollama</strong>, lmStudio: <strong>LM Studio</strong> })}</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>{step(3)}</div><h3 className="panel-title">{q.voiceTitle}</h3><p className="panel-body">{rich(q.voiceBody, { say: <code>{DOCS_CODE.macSay}</code>, whisper: <code>{DOCS_CODE.whisper}</code> })}</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>{step(4)}</div><h3 className="panel-title">{q.askTitle}</h3><p className="panel-body">{rich(q.askBody, { shortcut: <code>{DOCS_CODE.shortcut}</code>, macShortcut: <code>{DOCS_CODE.macShortcut}</code> })}</p></div></article>
          </div>
        </div>
      </section>

      <section className="section" id="install">
        <div className="wrap">
          <span className="eyebrow">{ins.eyebrow}</span>
          <h2 className="section-h2">{ins.title}</h2>
          <p className="section-sub">{rich(ins.sub, { link: <Link href={localePath(locale, "download")} style={underline}>{ins.subLink}</Link> })}</p>
          <div className="grid-2">
            <article className="panel"><div><h3 className="panel-title">{ins.windowsTitle}</h3><ol className="panel-body install-steps">
              {ins.windowsSteps.map((text, i) => <li key={i}>{rich(text, windowsValues)}</li>)}
            </ol></div></article>
            <article className="panel"><div><h3 className="panel-title">{ins.debTitle}</h3><ol className="panel-body install-steps">
              {ins.debSteps.map((text, i) => <li key={i}>{rich(text, debValues[i] ?? {})}</li>)}
            </ol></div></article>
            <article className="panel"><div><h3 className="panel-title">{ins.otherTitle}</h3><ol className="panel-body install-steps">
              {ins.otherSteps.map((text, i) => <li key={i}>{rich(text, otherValues[i] ?? {})}</li>)}
            </ol></div></article>
            <article className="panel"><div><h3 className="panel-title">{ins.firstTitle}</h3><ol className="panel-body install-steps">
              {ins.firstSteps.map((text, i) => <li key={i}>{rich(text, firstValues)}</li>)}
            </ol></div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{t.models.eyebrow}</span>
          <h2 className="section-h2">{t.models.title}</h2>
          <p className="section-sub">{t.models.sub}</p>
          <pre className="code-block" dir="ltr">{PROVIDER_PRESETS}</pre>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{t.status.eyebrow}</span>
          <h2 className="section-h2">{t.status.title}</h2>
          <div className="grid-2" style={{ marginTop: "32px" }}>
            <article className="panel"><div><h3 className="panel-title">{t.status.worksToday}</h3><ul className="panel-body feature-list">{AVAILABLE_FEATURES.map((id) => <li key={id}>{dict.features[id]}</li>)}</ul></div></article>
            <article className="panel"><div><h3 className="panel-title">{soon}</h3><ul className="panel-body feature-list">{SOON_FEATURES.map((id) => <li key={id}>{dict.features[id]}</li>)}</ul></div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{t.power.eyebrow}</span>
          <h2 className="section-h2">{t.power.title}</h2>
          <div className="grid-3" style={{ marginTop: "32px" }}>
            <article className="panel"><div><h3 className="panel-title">{t.power.showOnceTitle}</h3><p className="panel-body">{t.power.showOnceBody}</p></div></article>
            <article className="panel"><div><h3 className="panel-title">{t.power.watcherTitle}</h3><p className="panel-body">{t.power.watcherBody}</p></div></article>
            <article className="panel"><div><h3 className="panel-title">{t.power.messengerTitle}</h3><p className="panel-body">{rich(t.power.messengerBody, { link: <Link href={localePath(locale, "security")} style={underline}>{t.power.messengerLink}</Link> })}</p></div></article>
          </div>
        </div>
      </section>

      <SiteFooter locale={locale} dict={dict} path={PATH} />
    </main>
  );
}

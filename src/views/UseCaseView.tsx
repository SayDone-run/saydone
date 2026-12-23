import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import Link from "next/link";
import { Soon } from "@/components/Soon";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { USE_CASES, type UseCaseSlug } from "@/data/use-cases";
import { absoluteUrl, localePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import type { ViewProps } from "./types";

/** Search and sharing tags of one use-case page in one language. */
export function useCaseMeta(locale: Locale, slug: UseCaseSlug): Metadata {
  const t = getDict(locale).useCases[slug];
  return pageMeta(locale, { title: t.metaTitle, description: t.metaDescription, path: `use-cases/${slug}` });
}

export function UseCaseView({ locale, dict, slug }: ViewProps & { slug: UseCaseSlug }) {
  const data = USE_CASES[slug];
  const t = dict.useCases[slug];
  const shared = dict.useCase;
  const soon = dict.common.soon;
  const path = `use-cases/${slug}`;

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: shared.breadcrumbHome, item: absoluteUrl(locale) },
      { "@type": "ListItem", position: 2, name: t.title, item: absoluteUrl(locale, path) },
    ],
  };

  return (
    <main>
      <JsonLd data={breadcrumbJsonLd} />
      <SiteHeader locale={locale} dict={dict} path={path} bordered />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}{data.feature && <Soon id={data.feature} label={soon} />}</span>
          <h1 className="page-title">{t.headline}</h1>
          <p className="page-lead">{t.lead}</p>
          <div style={{ marginTop: "28px", display: "flex", gap: "14px", flexWrap: "wrap" }}>
            <Link href={localePath(locale, "download")} className="btn-white">{shared.cta}</Link>
            <Link href={localePath(locale, "docs")} className="btn-ghost">{shared.docsCta}</Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-3">
            {t.highlights.map((h, i) => {
              const feature = data.highlights[i];
              return (
                <article key={i} className="panel">
                  <div>
                    <h2 className="panel-title">{h.title}{feature && <Soon id={feature} label={soon} />}</h2>
                    <p className="panel-body">{h.body}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{shared.workflowEyebrow}</span>
          <h2 className="section-h2">{shared.workflowTitle}</h2>
          <div className="faq-list" style={{ marginTop: "32px" }}>
            {t.workflow.map((w, i) => {
              const meta = data.workflow[i];
              return (
                <article key={i} className="faq-item">
                  <div>
                    <div className="meta-quiet">{fmt(dict.common.stepLabel, { n: meta?.step ?? String(i + 1).padStart(2, "0") })}</div>
                    <h3 className="faq-q" style={{ marginTop: "8px" }}>{w.command}{meta?.soon && <Soon id={meta.soon} label={soon} />}</h3>
                  </div>
                  <div className="faq-a">
                    <p>{w.result}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{shared.specsEyebrow}</span>
          <div className="spec-list" style={{ maxWidth: "680px", marginTop: "16px" }}>
            {t.specs.map((s, i) => (
              <div key={i} className="spec-row">
                <span className="spec-label">{s.label}</span>
                <span className="spec-val" style={{ fontSize: "16px" }}>{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter locale={locale} dict={dict} path={path} />
    </main>
  );
}

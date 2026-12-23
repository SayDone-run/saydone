import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { FAQ_CATEGORIES } from "@/data/faq";
import { localeInfo } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import type { ViewProps } from "./types";

const PATH = "faq";

/** Search and sharing tags of this page in one language. */
export function faqMeta(locale: Locale): Metadata {
  const t = getDict(locale).faq;
  return pageMeta(locale, { title: t.metaTitle, description: t.metaDescription, path: PATH });
}

export function FaqView({ locale, dict }: ViewProps) {
  const t = dict.faq;
  const items = t.items.map((item, i) => ({
    q: item.q,
    a: fmt(item.a, { soon: dict.common.soon }),
    category: t.categories[FAQ_CATEGORIES[i] ?? "general"],
  }));

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: localeInfo(locale).htmlLang,
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  return (
    <main>
      <JsonLd data={faqJsonLd} />
      <SiteHeader locale={locale} dict={dict} path={PATH} bordered active="faq" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{t.lead}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="faq-list">
            {items.map((item, i) => (
              <article key={i} className="faq-item">
                <div>
                  <div className="meta-quiet" style={{ marginBottom: "8px" }}>{item.category}</div>
                  <h2 className="faq-q">{item.q}</h2>
                </div>
                <div className="faq-a">
                  <p>{item.a}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter locale={locale} dict={dict} path={PATH} />
    </main>
  );
}

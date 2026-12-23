import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { GitHubIcon } from "@/components/Icons";
import type { ViewProps } from "./types";

const PATH = "changelog";

/** Search and sharing tags of this page in one language. */
export function changelogMeta(locale: Locale): Metadata {
  const t = getDict(locale).changelog;
  return pageMeta(locale, { title: t.metaTitle, description: t.metaDescription, path: PATH });
}

export function ChangelogView({ locale, dict }: ViewProps) {
  const t = dict.changelog;
  return (
    <main>
      <SiteHeader locale={locale} dict={dict} path={PATH} bordered />
      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{t.lead}</p>
          <div style={{ marginTop: "24px" }}>
            <a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
              <GitHubIcon size={16} /><span>{t.button}</span>
            </a>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <div className="faq-list">
            {t.entries.map((entry, i) => (
              <article className="faq-item" key={i}>
                <div>
                  <div className="meta-quiet">{entry.meta}</div>
                  <h2 className="faq-q" style={{ marginTop: "8px" }}>{entry.title}</h2>
                </div>
                <div className="faq-a">
                  <p>{entry.body}</p>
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

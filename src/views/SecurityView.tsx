import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { GitHubIcon, ShieldIcon } from "@/components/Icons";
import { rich } from "@/i18n/format";
import type { ViewProps } from "./types";

const PATH = "security";

/** Search and sharing tags of this page in one language. */
export function securityMeta(locale: Locale): Metadata {
  const t = getDict(locale).security;
  return pageMeta(locale, { title: t.metaTitle, description: t.metaDescription, path: PATH });
}

export function SecurityView({ locale, dict }: ViewProps) {
  const t = dict.security;
  const soon = dict.common.soon;
  return (
    <main>
      <SiteHeader locale={locale} dict={dict} path={PATH} bordered active="security" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{t.lead}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>{t.confirmGuard.title}</span></h2><p className="panel-body">{rich(t.confirmGuard.body, { esc: <code>Esc</code> })}</p></div><div className="meta-quiet">{t.worksToday}</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>{t.chatLock.title}</span></h2><p className="panel-body">{t.chatLock.body}</p></div><div className="meta-quiet">{soon}</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>{t.fields.title}</span></h2><p className="panel-body">{rich(t.fields.body, { code: <code>{'type="password"'}</code> })}</p></div><div className="meta-quiet">{t.worksTodayChrome}</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>{t.profile.title}</span></h2><p className="panel-body">{t.profile.body}</p></div><div className="meta-quiet">{t.worksToday}</div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{t.vision.eyebrow}</span>
          <h2 className="section-h2">{t.vision.title}</h2>
          <div className="grid-2">
            <article className="panel"><div><h3 className="panel-title"><ShieldIcon size={18} /><span>{t.vision.captureTitle}</span></h3><p className="panel-body">{t.vision.captureBody}</p></div><div className="meta-quiet">{soon}</div></article>
            <article className="panel"><div><h3 className="panel-title"><ShieldIcon size={18} /><span>{t.vision.blocklistTitle}</span></h3><p className="panel-body">{rich(t.vision.blocklistBody, { state: <code>Blocked</code> })}</p></div><div className="meta-quiet">{t.worksTodayChrome}</div></article>
          </div>
          <div className="sec-table-wrap">
            <table className="sec-table">
              <thead><tr><th scope="col">{t.table.leavesTitle}</th><th scope="col">{t.table.staysTitle}</th></tr></thead>
              <tbody><tr>
                <td><p>{rich(t.table.leavesIntro, { you: <em>{t.table.leavesIntroYou}</em> })}</p><ul>{t.table.leaves.map((x, i) => <li key={i}>{x}</li>)}</ul></td>
                <td><ul>{t.table.stays.map((x, i) => <li key={i}>{x}</li>)}</ul></td>
              </tr></tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{t.audit.eyebrow}</span>
          <h2 className="section-h2">{t.audit.title}</h2>
          <p className="section-sub">{t.audit.sub}</p>
          <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
            <GitHubIcon size={16} /><span>{t.audit.button}</span>
          </a>
        </div>
      </section>

      <SiteFooter locale={locale} dict={dict} path={PATH} />
    </main>
  );
}

import type { Metadata } from "next";
import { getDict } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { pageMeta } from "@/lib/pageMeta";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { isAvailable } from "@/data/features";
import { AppleIcon, GitHubIcon, PhoneIcon, ShieldIcon, WindowsIcon } from "@/components/Icons";
import { localePath } from "@/i18n/config";
import type { ViewProps } from "./types";

const PATH = "download";

const installersReady = isAvailable("installers");
const platformReady = (key: string) => installersReady && (key !== "mac" || isAvailable("macInstaller"));
const latest = (file: string) => `${SITE.releasesUrl}/latest/download/${file}`;

/** The installers of each system, in the order of `download.platforms.<key>.files` in the dictionary. */
const PLATFORMS = [
  {
    key: "mac",
    icon: <AppleIcon size={20} />,
    title: "macOS",
    files: [latest("SayDone-Mac-Apple-Silicon.dmg"), latest("SayDone-Mac-Intel.dmg")],
  },
  {
    key: "win",
    icon: <WindowsIcon size={18} />,
    title: "Windows",
    files: [latest("SayDone-Windows.exe")],
  },
  {
    key: "linux",
    icon: null,
    title: "Linux",
    files: [latest("SayDone-Linux.AppImage"), latest("SayDone-Linux.deb")],
  },
] as const;

/** Search and sharing tags of this page in one language. */
export function downloadMeta(locale: Locale): Metadata {
  const t = getDict(locale).download;
  return pageMeta(locale, { title: t.metaTitle, description: t.metaDescription, path: PATH });
}

export function DownloadView({ locale, dict }: ViewProps) {
  const t = dict.download;
  const soon = dict.common.soon;
  return (
    <main>
      <SiteHeader locale={locale} dict={dict} path={PATH} bordered active="download" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{installersReady ? t.leadReady : t.leadSoon}</p>
          <div style={{ marginTop: "28px", display: "flex", gap: "14px", flexWrap: "wrap" }}>
            <a href={installersReady ? SITE.releasesUrl : SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
              <GitHubIcon size={16} />
              <span>{installersReady ? t.releasesButton : t.sourceButton}</span>
            </a>
            <Link href={`${localePath(locale, "docs")}#install`} className="btn-ghost">
              {t.howToInstall}
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            {PLATFORMS.map((p) => {
              const text = t.platforms[p.key];
              return (
                <article className="panel" key={p.key}>
                  <div>
                    <h2 className="panel-title">{p.icon}<span>{p.title}</span></h2>
                    <p className="panel-body">{text.body}</p>
                    <div className="spec-list" style={{ marginTop: "20px" }}>
                      <div className="spec-row"><span className="spec-label">{t.requirementLabel}</span><span className="meta-quiet">{text.requirement}</span></div>
                      <div className="spec-row"><span className="spec-label">{t.installerLabel}</span><span className="meta-quiet">{platformReady(p.key) ? t.installerFree : soon}</span></div>
                    </div>
                  </div>
                  {platformReady(p.key) ? (
                    <div>
                      <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                        {p.files.map((href, i) => (
                          <a key={href} href={href} className="btn-white">{text.files[i]}</a>
                        ))}
                      </div>
                      <p className="meta-quiet" style={{ marginTop: "14px" }}>{text.firstRun}</p>
                    </div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
                      <span className="meta-quiet">{soon}</span>
                      <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost" style={{ width: "fit-content" }}>
                        <GitHubIcon size={14} /><span>{t.followOnGithub}</span>
                      </a>
                    </div>
                  )}
                </article>
              );
            })}

            <article className="panel">
              <div>
                <h2 className="panel-title"><PhoneIcon size={19} /><span>Android</span></h2>
                <p className="panel-body">{t.androidBody}</p>
                <div className="spec-list" style={{ marginTop: "20px" }}>
                  <div className="spec-row"><span className="spec-label">{t.statusLabel}</span><span className="meta-quiet">{soon}</span></div>
                </div>
              </div>
              <span className="meta-quiet">{soon}</span>
            </article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">{t.integrity.eyebrow}</span>
          <h2 className="section-h2">{t.integrity.title}</h2>
          <p className="section-sub">{installersReady ? t.integrity.subReady : t.integrity.subSoon}</p>
          <div style={{ marginTop: "24px", display: "flex", alignItems: "center", gap: "10px" }}>
            <ShieldIcon size={16} />
            <span className="meta-quiet">{t.integrity.badge}</span>
          </div>
        </div>
      </section>

      <SiteFooter locale={locale} dict={dict} path={PATH} />
    </main>
  );
}

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { SITE } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/en";
import { fmt } from "@/i18n/format";
import { GitHubIcon, XIcon } from "./Icons";
import { LOCALES } from "@/i18n/config";
import { LanguageLinks } from "./LanguageSwitcher";

const sv = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const RedditIcon = () => (<svg {...sv}><ellipse cx="12" cy="14" rx="7.5" ry="5" /><circle cx="18.5" cy="5.5" r="1.5" /><path d="M12 9l1.5-5 5 1.5" /><circle cx="9.3" cy="13.5" r="0.9" fill="currentColor" /><circle cx="14.7" cy="13.5" r="0.9" fill="currentColor" /><path d="M9.5 16.3c1.5 1 3.5 1 5 0" /></svg>);
const HNIcon = () => (<svg {...sv}><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M8.5 7.5l3.5 5.5 3.5-5.5M12 13v4" /></svg>);
const OpenAIMark = () => (<svg {...sv}><circle cx="12" cy="12" r="7.5" /><path d="M12 4.5v15M5.5 8.25l13 7.5M5.5 15.75l13-7.5" /></svg>);
const ClaudeMark = () => (<svg {...sv}><path d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6L6 18" /></svg>);
const GeminiMark = () => (<svg {...sv}><path d="M12 3c.8 4.6 4.4 8.2 9 9-4.6.8-8.2 4.4-9 9-.8-4.6-4.4-8.2-9-9 4.6-.8 8.2-4.4 9-9z" /></svg>);
const GrokMark = () => (<svg {...sv}><path d="M5 19L19 5M9 5h10v10" /></svg>);
const OllamaMark = () => (<svg {...sv}><path d="M8 20v-7c0-3 1.8-5 4-5s4 2 4 5v7M9 8.5V4.5M15 8.5V4.5" /><circle cx="10.5" cy="13" r="0.8" fill="currentColor" /><circle cx="13.5" cy="13" r="0.8" fill="currentColor" /></svg>);

/** Product names: the same in every language. */
const WORKS = [
  { label: "OpenAI", icon: <OpenAIMark /> },
  { label: "Anthropic Claude", icon: <ClaudeMark /> },
  { label: "Google Gemini", icon: <GeminiMark /> },
  { label: "xAI Grok", icon: <GrokMark /> },
  { label: "Ollama", icon: <OllamaMark /> },
];

export function SiteFooter({
  locale,
  dict,
  path,
}: {
  locale: Locale;
  dict: Dict;
  /** The page this footer is on, without a language: "", "voices", "use-cases/messengers". */
  path: string;
}) {
  const t = dict.footer;
  const to = (page: string) => localePath(locale, page);
  const social = [
    { href: SITE.githubUrl, label: t.socialGithub, icon: <GitHubIcon size={18} /> },
    { href: SITE.xUrl, label: t.socialX, icon: <XIcon size={16} /> },
    { href: SITE.redditUrl, label: t.socialReddit, icon: <RedditIcon /> },
    { href: SITE.hnUrl, label: t.socialHn, icon: <HNIcon /> },
  ];
  return (
    <footer className="footer-band">
      <div className="wrap">
        <div className="prism-card">
          <div className="domain-frame">
            <div className="domain-text">saydone.run</div>
          </div>
          <div className="prism-right">
            <h2>{t.ctaTitle}</h2>
            <p>{t.ctaText}</p>
            <Link href={to("download")} className="btn-cta-final">
              {t.ctaButton}
            </Link>
          </div>
        </div>

        <div className="foot-grid">
          <div className="foot-col">
            <div style={{ display: "inline-flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
              <img
                src="/assets/logo-dot-orbit-mark.png"
                alt={t.logoAlt}
                width={36}
                height={36}
                style={{ width: "36px", height: "36px", borderRadius: "6px", objectFit: "cover" }}
              />
              <span style={{ fontSize: "13px", fontWeight: 500, color: "var(--ink)" }}>
                SayDone
              </span>
            </div>
            <p style={{ fontSize: "14px", lineHeight: 1.6, color: "var(--ink-2)", maxWidth: "300px" }}>
              {t.blurb}
            </p>
          </div>

          <div className="foot-col">
            <div className="foot-col-title">{t.productTitle}</div>
            <ul>
              <li><Link href={to("download")}>{t.productDownload}</Link></li>
              <li><Link href={to("voices")}>{t.productVoices}</Link></li>
              <li><Link href={to("docs")}>{t.productDocs}</Link></li>
              <li><Link href={to("security")}>{t.productSecurity}</Link></li>
              <li><Link href={to("changelog")}>{t.productChangelog}</Link></li>
            </ul>
          </div>

          <div className="foot-col">
            <div className="foot-col-title">{t.useCasesTitle}</div>
            <ul>
              <li><Link href={to("use-cases/mac-voice-control")}>{t.useCaseMac}</Link></li>
              <li><Link href={to("use-cases/windows-voice-control")}>{t.useCaseWindows}</Link></li>
              <li><Link href={to("use-cases/phone-remote")}>{t.useCaseAndroid}</Link></li>
              <li><Link href={to("use-cases/messengers")}>{t.useCaseMessengers}</Link></li>
              <li><Link href={to("use-cases/local-ollama-voice-ai")}>{t.useCaseLocal}</Link></li>
            </ul>
          </div>

          <div className="foot-col">
            <div className="foot-col-title">{t.specsTitle}</div>
            <ul>
              <li><Link href={to("faq")}>{t.specsFaq}</Link></li>
              <li><a href="/llms.txt">{t.specsLlms}</a></li>
              <li><a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer">{t.specsReleases}</a></li>
              <li><a href={SITE.issuesUrl} target="_blank" rel="noopener noreferrer">{t.specsIssues}</a></li>
            </ul>
          </div>
          <div className="foot-col">
            <div className="foot-col-title">{t.communityTitle}</div>
            <ul>
              <li><a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer">GitHub · SayDone-run/saydone</a></li>
              <li><a href={SITE.xUrl} target="_blank" rel="noopener noreferrer">X · @SayDoneRun</a></li>
              <li><a href={SITE.redditUrl} target="_blank" rel="noopener noreferrer">Reddit · u/saydonerun</a></li>
              <li><a href={SITE.hnUrl} target="_blank" rel="noopener noreferrer">Hacker News · saydonerun</a></li>
            </ul>
          </div>
        </div>

        <div className="foot-tiles">
          <div className="foot-tile-group">
            <div className="foot-col-title">{t.communityTitle}</div>
            <div className="foot-tile-row">
              {social.map((x) => (
                <a key={x.href} href={x.href} target="_blank" rel="noopener noreferrer" className="foot-tile" aria-label={x.label} title={x.label}>{x.icon}</a>
              ))}
            </div>
          </div>
          <div className="foot-tile-group">
            <div className="foot-col-title">{t.worksWithTitle}</div>
            <div className="foot-tile-row">
              {WORKS.map((x) => (
                <span key={x.label} className="foot-tile foot-tile-static" role="img" aria-label={x.label} title={x.label}>{x.icon}</span>
              ))}
            </div>
          </div>
        </div>

        {LOCALES.length > 1 && (
          <nav className="foot-langs" aria-label={dict.common.languages} data-language-switcher="">
            <div className="foot-col-title">{dict.common.languages}</div>
            <LanguageLinks locale={locale} path={path} className="foot-lang-list" />
          </nav>
        )}

        <div className="foot-bar">
          <span>© SayDone · <a href={SITE.licenseUrl} target="_blank" rel="noopener noreferrer">{t.license}</a> · {fmt(t.createdBy, { name: SITE.author })} · <Link href={to("security")}>{t.securityLink}</Link></span>
          <span className="foot-disclaimer">{t.disclaimer}</span>
        </div>
      </div>
    </footer>
  );
}

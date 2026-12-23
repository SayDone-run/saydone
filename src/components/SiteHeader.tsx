/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { SITE } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/en";
import { GitHubIcon } from "./Icons";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function SiteHeader({
  locale,
  dict,
  path,
  bordered = false,
  active,
}: {
  locale: Locale;
  dict: Dict;
  /** The page this header is on, without a language: "", "voices", "use-cases/messengers". */
  path: string;
  bordered?: boolean;
  active?: "voices" | "docs" | "security" | "download" | "faq";
}) {
  const t = dict.nav;
  return (
    <header className={bordered ? "nav nav-bordered" : "nav"}>
      <div className="wrap nav-row">
        <Link href={localePath(locale)} className="logo" aria-label={t.homeAria}>
          <img
            src="/assets/logo-dot-orbit-mark.png"
            className="brand-mark"
            alt={t.logoAlt}
            width={34}
            height={34}
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "7px",
              objectFit: "cover",
              display: "block",
            }}
          />
          <span>SayDone</span>
        </Link>
        <nav aria-label={t.primaryAria}>
          <ul className="nav-links">
            <li>
              <Link href={localePath(locale, "voices")} className={active === "voices" ? "active" : undefined}>
                {t.voices}
              </Link>
            </li>
            <li>
              <Link href={localePath(locale, "docs")} className={active === "docs" ? "active" : undefined}>
                {t.docs}
              </Link>
            </li>
            <li>
              <Link href={localePath(locale, "security")} className={active === "security" ? "active" : undefined}>
                {t.security}
              </Link>
            </li>
            <li>
              <Link href={localePath(locale, "download")} className={active === "download" ? "active" : undefined}>
                {t.download}
              </Link>
            </li>
            <li className="nav-github-item">
              <a
                href={SITE.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-github"
                aria-label={t.githubAria}
              >
                <GitHubIcon size={15} />
                <span>GitHub</span>
              </a>
            </li>
            <li className="nav-lang">
              <LanguageSwitcher locale={locale} path={path} label={dict.common.language} />
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

import { LOCALES, localeInfo, localePath, type Locale } from "@/i18n/config";

/** The site can be served from a sub-folder; plain links have to add it themselves. */
const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim().replace(/\/+$/, "");

function languageHref(locale: Locale, path: string) {
  return `${BASE_PATH}${localePath(locale, path)}`;
}

function GlobeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9s1.3-6.5 3.9-9z" />
    </svg>
  );
}

/**
 * Links to the same page in every language. They are ordinary links, so they work without scripts
 * and search engines can follow them; nobody is redirected by the language of their browser.
 */
export function LanguageLinks({ locale, path, className }: { locale: Locale; path: string; className?: string }) {
  return (
    <ul className={className}>
      {LOCALES.map((l) => (
        <li key={l.code}>
          <a
            href={languageHref(l.code, path)}
            hrefLang={l.htmlLang}
            lang={l.htmlLang}
            aria-current={l.code === locale ? "true" : undefined}
          >
            {l.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The language menu in the header: a closed list that opens on click, without scripts. */
export function LanguageSwitcher({ locale, path, label }: { locale: Locale; path: string; label: string }) {
  const current = localeInfo(locale);
  // With one language live there is nothing to choose.
  if (LOCALES.length < 2) return null;
  return (
    <details className="lang-switch" data-language-switcher="">
      <summary aria-label={`${label}: ${current.name}`}>
        <GlobeIcon />
        <span className="lang-switch-current" lang={current.htmlLang}>{current.name}</span>
      </summary>
      <nav className="lang-switch-menu" aria-label={label}>
        <LanguageLinks locale={locale} path={path} />
      </nav>
    </details>
  );
}

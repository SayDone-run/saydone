import "@/app/globals.css";
import { SITE } from "@/data/site";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl, localeInfo, type Locale } from "@/i18n/config";
import { getDict } from "@/i18n";

/**
 * The frame of every page: <html> with the page's language and writing direction, and the facts about
 * the site and the app that search engines and AI assistants read.
 */
export function SiteLayout({
  locale,
  fontClassName,
  children,
}: Readonly<{
  locale: Locale;
  /** The font variables of this language group, from src/lib/fonts-*.ts. */
  fontClassName: string;
  children: React.ReactNode;
}>) {
  const dict = getDict(locale);
  const info = localeInfo(locale);
  const home = absoluteUrl(locale);

  /** The organisation is one and the same in every language, so its address is the site's main one. */
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.name,
    url: `${SITE.url}/`,
    logo: SITE.logo,
    description: dict.meta.description,
    sameAs: [SITE.githubUrl, SITE.xUrl, SITE.redditUrl, SITE.hnUrl],
  };

  /** Tells search engines the site's name, so results show "SayDone" and not the bare address. */
  const siteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: home,
    inLanguage: info.htmlLang,
  };

  const appJsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "SayDone",
    applicationCategory: "UtilitiesApplication",
    // Only the systems with an installer today; macOS joins when its installer is out.
    operatingSystem: "Windows 10, Windows 11, Linux",
    url: home,
    downloadUrl: absoluteUrl(locale, "download"),
    image: SITE.ogImage,
    softwareVersion: SITE.version,
    license: "https://opensource.org/licenses/MIT",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    description: dict.meta.appDescription,
    inLanguage: info.htmlLang,
  };

  return (
    <html lang={info.htmlLang} dir={info.dir} className={fontClassName}>
      <body>
        <JsonLd data={orgJsonLd} />
        <JsonLd data={siteJsonLd} />
        <JsonLd data={appJsonLd} />
        {children}
      </body>
    </html>
  );
}

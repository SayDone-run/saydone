import type { Metadata } from "next";
import { Inter_Tight, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { SITE } from "@/data/site";
import { JsonLd } from "@/components/JsonLd";

const interTight = Inter_Tight({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "SayDone — Voice Operating Layer for Mac, Windows & Linux",
    template: "%s | SayDone",
  },
  description: SITE.metaDescription,
  keywords: [
    "voice operating layer",
    "macOS voice control",
    "Windows voice control",
    "AI voice desktop assistant",
    "local Ollama voice AI",
    "Chrome voice control",
    "SayDone",
    "open source MIT voice agent",
  ],
  alternates: {
    canonical: `${SITE.url}/`,
  },
  openGraph: {
    type: "website",
    url: `${SITE.url}/`,
    siteName: SITE.name,
    title: "SayDone — Voice Operating Layer for Mac, Windows & Linux",
    description: SITE.metaDescription,
    images: [
      {
        url: SITE.ogImage,
        width: 1200,
        height: 630,
        alt: "SayDone — Voice Operating Layer",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "SayDone — Voice Operating Layer for Mac, Windows & Linux",
    description: SITE.metaDescription,
    images: [SITE.ogImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
};

const orgJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE.name,
  url: `${SITE.url}/`,
  logo: SITE.logo,
  description: SITE.metaDescription,
  sameAs: [SITE.githubUrl, SITE.xUrl, SITE.redditUrl, SITE.hnUrl],
};

/** Tells search engines the site's name, so results show "SayDone" and not the bare address. */
const siteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE.name,
  url: `${SITE.url}/`,
  inLanguage: "en",
};

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "SayDone",
  applicationCategory: "UtilitiesApplication",
  // Only the systems with an installer today; macOS joins when its installer is out.
  operatingSystem: "Windows 10, Windows 11, Linux",
  url: `${SITE.url}/`,
  downloadUrl: `${SITE.url}/download/`,
  image: SITE.ogImage,
  softwareVersion: SITE.version,
  license: "https://opensource.org/licenses/MIT",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  description: SITE.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${interTight.variable} ${instrumentSerif.variable}`}
    >
      <body>
        <JsonLd data={orgJsonLd} />
        <JsonLd data={siteJsonLd} />
        <JsonLd data={appJsonLd} />
        {children}
      </body>
    </html>
  );
}

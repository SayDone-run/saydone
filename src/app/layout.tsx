import type { Metadata } from "next";
import { Inter_Tight, Instrument_Serif, JetBrains_Mono } from "next/font/google";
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

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "SayDone — Voice Operating Layer for Mac, Windows & Phone",
    template: "%s | SayDone",
  },
  description: SITE.description,
  keywords: [
    "voice operating layer",
    "macOS voice control",
    "Windows voice control",
    "AI voice desktop assistant",
    "Phone Remote computer control",
    "offline Ollama voice AI",
    "full duplex barge-in",
    "SayDone",
    "open source MIT voice agent",
  ],
  alternates: {
    canonical: SITE.url,
  },
  openGraph: {
    type: "website",
    url: SITE.url,
    siteName: SITE.name,
    title: "SayDone — Voice Operating Layer for Mac, Windows & Phone",
    description: SITE.description,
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
    title: "SayDone — Voice Operating Layer for Mac, Windows & Phone",
    description: SITE.description,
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
  url: SITE.url,
  sameAs: [SITE.githubUrl, SITE.xUrl, SITE.redditUrl, SITE.hnUrl],
};

const appJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "SayDone",
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "macOS, Windows, Android, iOS Web PWA",
  url: SITE.url,
  downloadUrl: `${SITE.url}/download`,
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
      className={`${interTight.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <JsonLd data={orgJsonLd} />
        <JsonLd data={appJsonLd} />
        {children}
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";

const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

export const metadata: Metadata = {
  title: "SayDone — iPhone App",
  description:
    "Installable SayDone home-screen web app for iPhone: voice commands, Apple Maps, Google Maps, Waze, Drive Mode, and Apple Shortcuts.",
  manifest: `${BASE}/app/manifest.webmanifest`,
  appleWebApp: {
    capable: true,
    title: "SayDone",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: `${BASE}/app/icon-192.png`, sizes: "192x192", type: "image/png" },
      { url: `${BASE}/app/icon-512.png`, sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: `${BASE}/app/icon-180.png`, sizes: "180x180", type: "image/png" }],
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function AppPwaLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}

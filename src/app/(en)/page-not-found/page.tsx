import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { getDict } from "@/i18n";

/**
 * The page for an address that does not exist. The build copies it to /404.html, which the host serves
 * for every unknown address: the built-in one has no site frame when the site has more than one root layout.
 */
export const metadata: Metadata = { title: getDict("en").notFound.metaTitle, robots: { index: false, follow: true } };

export default function Page() {
  const dict = getDict("en");
  const t = dict.notFound;
  return (
    <main>
      <SiteHeader locale="en" dict={dict} path="" bordered />
      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-lead">{t.lead}</p>
          <p style={{ marginTop: 28 }}>
            <Link href="/" className="btn-white">{t.home}</Link>
          </p>
        </div>
      </section>
      <SiteFooter locale="en" dict={dict} path="" />
    </main>
  );
}

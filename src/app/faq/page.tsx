import type { Metadata } from "next";
import { pageMeta } from "@/lib/pageMeta";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { FAQ_ITEMS } from "@/data/faq";
import { SITE } from "@/data/site";

export const metadata: Metadata = pageMeta({
  title: "FAQ: What Works Today, Models, Voices & Privacy",
  description:
    "Direct answers about SayDone: what works today, what is coming soon, Chrome control, confirmations, supported models, voices, privacy and MIT licensing.",
  path: "/faq",
});

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.a,
    },
  })),
};

export default function FaqPage() {
  return (
    <main>
      <JsonLd data={faqJsonLd} />
      <SiteHeader bordered active="faq" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Frequently asked questions</span>
          <h1 className="page-title">Direct answers.</h1>
          <p className="page-lead">
            Everything you need to know about how SayDone operates on macOS,
            Windows, and Linux — and how it protects your privacy.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="faq-list">
            {FAQ_ITEMS.map((item) => (
              <article key={item.q} className="faq-item">
                <div>
                  <div className="meta-quiet" style={{ marginBottom: "8px" }}>{item.category}</div>
                  <h2 className="faq-q">{item.q}</h2>
                </div>
                <div className="faq-a">
                  <p>{item.a}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
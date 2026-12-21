import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { FAQ_ITEMS } from "@/data/faq";
import { SITE } from "@/data/site";

export const metadata: Metadata = {
  title: "FAQ — SayDone Voice Operating Layer",
  description:
    "Direct answers to common questions about SayDone: macOS & Windows background OS control, <150ms barge-in, 11 cosmic voices, offline Ollama mode, Chat-Header Lock, and MIT licensing.",
  alternates: { canonical: `${SITE.url}/faq` },
};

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
          <span className="eyebrow">FREQUENTLY ASKED QUESTIONS</span>
          <h1 className="page-title">Direct answers. Zero marketing filler.</h1>
          <p className="page-lead">
            Everything you need to know about how SayDone operates on macOS,
            Windows, and Phone Remote — and how it protects your privacy.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="faq-list">
            {FAQ_ITEMS.map((item) => (
              <article key={item.q} className="faq-item">
                <div>
                  <div className="meta-quiet" style={{ marginBottom: "8px" }}>{item.category.toUpperCase()}</div>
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
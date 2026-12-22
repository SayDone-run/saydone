import type { Metadata } from "next";
import Link from "next/link";
import { Soon } from "@/components/Soon";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { USE_CASES } from "@/data/use-cases";
import { SITE } from "@/data/site";

export function generateStaticParams() {
  return Object.keys(USE_CASES).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = USE_CASES[slug];
  if (!data) return {};
  return {
    title: data.metaTitle,
    description: data.metaDescription,
    alternates: { canonical: `${SITE.url}/use-cases/${data.slug}` },
  };
}

export default async function UseCaseRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = USE_CASES[slug];
  if (!data) notFound();

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
      { "@type": "ListItem", position: 2, name: "Use Cases", item: `${SITE.url}/use-cases/${data.slug}` },
      { "@type": "ListItem", position: 3, name: data.title, item: `${SITE.url}/use-cases/${data.slug}` },
    ],
  };

  return (
    <main>
      <JsonLd data={breadcrumbJsonLd} />
      <SiteHeader bordered />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">{data.eyebrow}{data.feature && <Soon id={data.feature} />}</span>
          <h1 className="page-title">{data.headline}</h1>
          <p className="page-lead">{data.lead}</p>
          <div style={{ marginTop: "28px", display: "flex", gap: "14px", flexWrap: "wrap" }}>
            <Link href="/download" className="btn-white">Get SayDone Free ↗</Link>
            <Link href="/docs" className="btn-ghost">Quick Start Docs →</Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-3">
            {data.highlights.map((h) => (
              <article key={h.title} className="panel">
                <div>
                  <h2 className="panel-title">{h.title}{h.soon && <Soon id={h.soon} />}</h2>
                  <p className="panel-body">{h.body}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Real workflow examples</span>
          <h2 className="section-h2">Speak once. Executed quietly in the background.</h2>
          <div className="faq-list" style={{ marginTop: "32px" }}>
            {data.workflow.map((w) => (
              <article key={w.step} className="faq-item">
                <div>
                  <div className="meta-quiet">Step {w.step}</div>
                  <h3 className="faq-q" style={{ marginTop: "8px" }}>{w.command}{w.soon && <Soon id={w.soon} />}</h3>
                </div>
                <div className="faq-a">
                  <p>{w.result}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Technical specifications</span>
          <div className="spec-list" style={{ maxWidth: "680px", marginTop: "16px" }}>
            {data.specs.map((s) => (
              <div key={s.label} className="spec-row">
                <span className="spec-label">{s.label}</span>
                <span className="spec-val" style={{ fontSize: "16px" }}>{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
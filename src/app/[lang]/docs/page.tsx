import type { Metadata } from "next";
import { DocsView, docsMeta } from "@/views/DocsView";
import { getDict } from "@/i18n";
import { langParams, toLocale } from "@/i18n/params";

type Props = { params: Promise<{ lang: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return langParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return docsMeta(toLocale((await params).lang));
}

export default async function Page({ params }: Props) {
  const locale = toLocale((await params).lang);
  return <DocsView locale={locale} dict={getDict(locale)} />;
}

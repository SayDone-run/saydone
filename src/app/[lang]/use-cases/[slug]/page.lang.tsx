import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UseCaseView, useCaseMeta } from "@/views/UseCaseView";
import { USE_CASE_SLUGS, isUseCaseSlug } from "@/data/use-cases";
import { getDict } from "@/i18n";
import { langParams, toLocale } from "@/i18n/params";

type Props = { params: Promise<{ lang: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return langParams().flatMap(({ lang }) => USE_CASE_SLUGS.map((slug) => ({ lang, slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  return isUseCaseSlug(slug) ? useCaseMeta(toLocale(lang), slug) : {};
}

export default async function Page({ params }: Props) {
  const { lang, slug } = await params;
  const locale = toLocale(lang);
  if (!isUseCaseSlug(slug)) notFound();
  return <UseCaseView locale={locale} dict={getDict(locale)} slug={slug} />;
}

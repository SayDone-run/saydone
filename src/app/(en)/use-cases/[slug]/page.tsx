import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UseCaseView, useCaseMeta } from "@/views/UseCaseView";
import { USE_CASE_SLUGS, isUseCaseSlug } from "@/data/use-cases";
import { getDict } from "@/i18n";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return USE_CASE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return isUseCaseSlug(slug) ? useCaseMeta("en", slug) : {};
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  if (!isUseCaseSlug(slug)) notFound();
  return <UseCaseView locale="en" dict={getDict("en")} slug={slug} />;
}

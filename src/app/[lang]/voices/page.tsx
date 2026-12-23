import type { Metadata } from "next";
import { VoicesView, voicesMeta } from "@/views/VoicesView";
import { getDict } from "@/i18n";
import { langParams, toLocale } from "@/i18n/params";

type Props = { params: Promise<{ lang: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return langParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return voicesMeta(toLocale((await params).lang));
}

export default async function Page({ params }: Props) {
  const locale = toLocale((await params).lang);
  return <VoicesView locale={locale} dict={getDict(locale)} />;
}

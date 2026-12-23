import type { Metadata } from "next";
import { SiteLayout } from "@/views/SiteLayout";
import { rootMeta } from "@/lib/pageMeta";
import { fontClassName } from "@/lib/fonts-all";
import { langParams, toLocale } from "@/i18n/params";

type Props = Readonly<{ children: React.ReactNode; params: Promise<{ lang: string }> }>;

/** Every other language lives under its code: "/ru/", "/ru/voices/". No other address exists. */
export const dynamicParams = false;

export function generateStaticParams() {
  return langParams();
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  return rootMeta(toLocale((await params).lang));
}

export default async function LocaleLayout({ children, params }: Props) {
  return (
    <SiteLayout locale={toLocale((await params).lang)} fontClassName={fontClassName}>
      {children}
    </SiteLayout>
  );
}

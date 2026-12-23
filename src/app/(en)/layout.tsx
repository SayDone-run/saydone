import type { Metadata } from "next";
import { SiteLayout } from "@/views/SiteLayout";
import { rootMeta } from "@/lib/pageMeta";
import { fontClassName } from "@/lib/fonts-latin";

/** English pages keep the short addresses: "/", "/voices/", and so on. */
export const metadata: Metadata = rootMeta("en");

export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <SiteLayout locale="en" fontClassName={fontClassName}>
      {children}
    </SiteLayout>
  );
}

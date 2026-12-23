import type { Metadata } from "next";
import { FaqView, faqMeta } from "@/views/FaqView";
import { getDict } from "@/i18n";

export const metadata: Metadata = faqMeta("en");

export default function Page() {
  return <FaqView locale="en" dict={getDict("en")} />;
}

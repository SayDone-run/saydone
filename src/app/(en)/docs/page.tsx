import type { Metadata } from "next";
import { DocsView, docsMeta } from "@/views/DocsView";
import { getDict } from "@/i18n";

export const metadata: Metadata = docsMeta("en");

export default function Page() {
  return <DocsView locale="en" dict={getDict("en")} />;
}

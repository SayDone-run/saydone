import type { Metadata } from "next";
import { SecurityView, securityMeta } from "@/views/SecurityView";
import { getDict } from "@/i18n";

export const metadata: Metadata = securityMeta("en");

export default function Page() {
  return <SecurityView locale="en" dict={getDict("en")} />;
}

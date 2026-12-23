import type { Metadata } from "next";
import { VoicesView, voicesMeta } from "@/views/VoicesView";
import { getDict } from "@/i18n";

export const metadata: Metadata = voicesMeta("en");

export default function Page() {
  return <VoicesView locale="en" dict={getDict("en")} />;
}

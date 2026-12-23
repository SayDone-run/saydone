import type { Metadata } from "next";
import { HomeView, homeMeta } from "@/views/HomeView";
import { getDict } from "@/i18n";

export const metadata: Metadata = homeMeta("en");

export default function Page() {
  return <HomeView locale="en" dict={getDict("en")} />;
}

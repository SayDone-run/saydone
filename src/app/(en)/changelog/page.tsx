import type { Metadata } from "next";
import { ChangelogView, changelogMeta } from "@/views/ChangelogView";
import { getDict } from "@/i18n";

export const metadata: Metadata = changelogMeta("en");

export default function Page() {
  return <ChangelogView locale="en" dict={getDict("en")} />;
}

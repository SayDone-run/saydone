import type { Metadata } from "next";
import { DownloadView, downloadMeta } from "@/views/DownloadView";
import { getDict } from "@/i18n";

export const metadata: Metadata = downloadMeta("en");

export default function Page() {
  return <DownloadView locale="en" dict={getDict("en")} />;
}

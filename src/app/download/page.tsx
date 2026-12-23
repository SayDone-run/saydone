import type { Metadata } from "next";
import { pageMeta } from "@/lib/pageMeta";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { isAvailable, SOON_TEXT } from "@/data/features";
import { AppleIcon, GitHubIcon, PhoneIcon, ShieldIcon, WindowsIcon } from "@/components/Icons";

export const metadata: Metadata = pageMeta({
  title: "Download SayDone — macOS, Windows & Linux",
  description:
    "SayDone is free and open source under the MIT License. Download the installer for Windows or Linux; macOS is coming soon.",
  path: "/download",
});

const installersReady = isAvailable("installers");
const platformReady = (key: string) => installersReady && (key !== "mac" || isAvailable("macInstaller"));
const latest = (file: string) => `${SITE.releasesUrl}/latest/download/${file}`;

const PLATFORMS = [
  {
    key: "mac",
    icon: <AppleIcon size={20} />,
    title: "macOS",
    body: "Desktop app for Apple Silicon and Intel Macs. Controls Chrome, opens and focuses apps, works with local files and speaks replies through the macOS system voice.",
    requirement: "macOS (minimum version confirmed at release)",
    files: [
      { label: "Download for Apple Silicon", href: latest("SayDone-Mac-Apple-Silicon.dmg") },
      { label: "Download for Intel", href: latest("SayDone-Mac-Intel.dmg") },
    ],
    firstRun: "First launch: open SayDone once, then go to System Settings → Privacy & Security and choose Open Anyway.",
  },
  {
    key: "win",
    icon: <WindowsIcon size={18} />,
    title: "Windows",
    body: "Desktop app for 64-bit Windows. Controls Chrome, opens and focuses apps, works with local files and speaks replies through the Windows system voice.",
    requirement: "Windows 10 or 11, 64-bit",
    files: [{ label: "Download for Windows", href: latest("SayDone-Windows.exe") }],
    firstRun: "First launch: if Windows shows a blue warning, choose More info → Run anyway.",
  },
  {
    key: "linux",
    icon: null,
    title: "Linux",
    body: "Desktop app for Linux. Our model and browser tests run here first. Replies are spoken through espeak-ng or speech-dispatcher when installed.",
    requirement: "64-bit Linux desktop",
    files: [
      { label: "Download AppImage", href: latest("SayDone-Linux.AppImage") },
      { label: "Download .deb", href: latest("SayDone-Linux.deb") },
    ],
    firstRun: "First launch: allow the AppImage to run as a program, or install the .deb.",
  },
] as const;

export default function DownloadPage() {
  return (
    <main>
      <SiteHeader bordered active="download" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Download, open source under MIT</span>
          <h1 className="page-title">Install on your computer.</h1>
          <p className="page-lead">
            Free and open source. {installersReady
              ? "Installers for Windows and Linux are ready. macOS is coming soon."
              : "Public installers are coming soon. Until then, the full source code is on GitHub and you can follow releases there."}
          </p>
          <div style={{ marginTop: "28px", display: "flex", gap: "14px", flexWrap: "wrap" }}>
            <a href={installersReady ? SITE.releasesUrl : SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
              <GitHubIcon size={16} />
              <span>{installersReady ? "View GitHub Releases ↗" : "Source code on GitHub ↗"}</span>
            </a>
            <Link href="/docs#install" className="btn-ghost">
              How to install →
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            {PLATFORMS.map((p) => (
              <article className="panel" key={p.key}>
                <div>
                  <h2 className="panel-title">{p.icon}<span>{p.title}</span></h2>
                  <p className="panel-body">{p.body}</p>
                  <div className="spec-list" style={{ marginTop: "20px" }}>
                    <div className="spec-row"><span className="spec-label">Requirement</span><span className="meta-quiet">{p.requirement}</span></div>
                    <div className="spec-row"><span className="spec-label">Installer</span><span className="meta-quiet">{platformReady(p.key) ? "Free, direct download" : SOON_TEXT}</span></div>
                  </div>
                </div>
                {platformReady(p.key) ? (
                  <div>
                    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                      {p.files.map((f) => (
                        <a key={f.href} href={f.href} className="btn-white">{f.label}</a>
                      ))}
                    </div>
                    <p className="meta-quiet" style={{ marginTop: "14px" }}>{p.firstRun}</p>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
                    <span className="meta-quiet">{SOON_TEXT}</span>
                    <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost" style={{ width: "fit-content" }}>
                      <GitHubIcon size={14} /><span>Follow on GitHub ↗</span>
                    </a>
                  </div>
                )}
              </article>
            ))}

            <article className="panel">
              <div>
                <h2 className="panel-title"><PhoneIcon size={19} /><span>Android</span></h2>
                <p className="panel-body">
                  An Android app that sends your voice commands to SayDone on your
                  computer is planned. It is not available yet.
                </p>
                <div className="spec-list" style={{ marginTop: "20px" }}>
                  <div className="spec-row"><span className="spec-label">Status</span><span className="meta-quiet">{SOON_TEXT}</span></div>
                </div>
              </div>
              <span className="meta-quiet">{SOON_TEXT}</span>
            </article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Build integrity</span>
          <h2 className="section-h2">Checksums with every installer.</h2>
          <p className="section-sub">
            {installersReady
              ? "SayDone is not signed with a paid certificate, so Windows may warn you on first launch. Each release lists SHA-256 checksums so you can verify the files before installing."
              : "When installers are published, each release on GitHub will list SHA-256 checksums next to the files so you can verify them before installing. Coming soon."}
          </p>
          <div style={{ marginTop: "24px", display: "flex", alignItems: "center", gap: "10px" }}>
            <ShieldIcon size={16} />
            <span className="meta-quiet">Open source · MIT License · No analytics code in the app</span>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

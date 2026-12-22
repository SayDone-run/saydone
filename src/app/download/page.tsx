import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { AppleIcon, GitHubIcon, PhoneIcon, ShieldIcon, WindowsIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Download SayDone — macOS, Windows, Android & Phone Remote",
  description:
    "Download SayDone free under the MIT License for macOS (.dmg), Windows (.exe), Android (.apk), and Phone Remote PWA (app.saydone.run). Verified SHA-256 releases.",
  alternates: { canonical: `${SITE.url}/download` },
};

const SHA_SNIPPET = [
  "# macOS verification",
  "shasum -a 256 SayDone-0.1.0-universal.dmg",
  "",
  "# Windows PowerShell verification",
  "Get-FileHash .\\SayDone-Setup-0.1.0-x64.exe -Algorithm SHA256",
].join("\n");

export default function DownloadPage() {
  return (
    <main>
      <SiteHeader bordered active="download" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Download, open source under MIT</span>
          <h1 className="page-title">Install on every screen you own.</h1>
          <p className="page-lead">
            Free, open source, and local-first. Every desktop installer and mobile
            build is published on GitHub Releases with verifiable SHA-256 checksums.
          </p>
          <div style={{ marginTop: "28px", display: "flex", gap: "14px", flexWrap: "wrap" }}>
            <a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
              <GitHubIcon size={16} />
              <span>View GitHub Releases ↗</span>
            </a>
            <Link href="/docs" className="btn-ghost">
              1-Minute Quick Start →
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <article className="panel">
              <div>
                <h2 className="panel-title"><AppleIcon size={20} /><span>macOS (.dmg)</span></h2>
                <p className="panel-body">
                  Native Universal build for Apple Silicon (M1–M4) and Intel Macs.
                  Uses Apple Accessibility API (AXUIElement), local Silero VAD, and
                  optional native Ollama acceleration.
                </p>
                <div className="spec-list" style={{ marginTop: "20px" }}>
                  <div className="spec-row"><span className="spec-label">Requirement</span><span className="meta-quiet">macOS 14 Sonoma or newer</span></div>
                  <div className="spec-row"><span className="spec-label">Package</span><span className="meta-quiet">SayDone-0.1.0-universal.dmg</span></div>
                </div>
              </div>
              <a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer" className="btn-white" style={{ width: "fit-content" }}>
                Download macOS .dmg ↗
              </a>
            </article>

            <article className="panel">
              <div>
                <h2 className="panel-title"><WindowsIcon size={18} /><span>Windows (.exe)</span></h2>
                <p className="panel-body">
                  Native 64-bit Windows installer powered by Microsoft UI Automation
                  (UIA), PowerShell, and Browser CDP. Supports CUDA / DirectML for
                  local Ollama models.
                </p>
                <div className="spec-list" style={{ marginTop: "20px" }}>
                  <div className="spec-row"><span className="spec-label">Requirement</span><span className="meta-quiet">Windows 11 or Windows 10 (x64)</span></div>
                  <div className="spec-row"><span className="spec-label">Package</span><span className="meta-quiet">SayDone-Setup-0.1.0-x64.exe</span></div>
                </div>
              </div>
              <a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer" className="btn-white" style={{ width: "fit-content" }}>
                Download Windows .exe ↗
              </a>
            </article>

            <article className="panel">
              <div>
                <h2 className="panel-title"><PhoneIcon size={19} /><span>Phone Remote (iPhone &amp; Web PWA)</span></h2>
                <p className="panel-body">
                  Control your Mac or Windows desktop by voice from anywhere over an
                  end-to-end encrypted tunnel. Open on Safari iOS or Chrome Android
                  and scan the QR code in your desktop app.
                </p>
                <div className="spec-list" style={{ marginTop: "20px" }}>
                  <div className="spec-row"><span className="spec-label">Endpoint</span><span className="meta-quiet">https://app.saydone.run</span></div>
                  <div className="spec-row"><span className="spec-label">Encryption</span><span className="meta-quiet">E2EE device-paired session</span></div>
                </div>
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <Link href="/app" className="btn-white" style={{ width: "fit-content" }}>
                  iPhone Home-Screen App (test) →
                </Link>
                <a href={SITE.appUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost" style={{ width: "fit-content" }}>
                  Open app.saydone.run ↗
                </a>
              </div>
            </article>

            <article className="panel">
              <div>
                <h2 className="panel-title"><PhoneIcon size={19} /><span>Android (.apk)</span></h2>
                <p className="panel-body">
                  Standalone Android client with hardware button wake, background
                  Bluetooth headset audio routing, and direct E2EE pairing to your
                  desktop SayDone instance.
                </p>
                <div className="spec-list" style={{ marginTop: "20px" }}>
                  <div className="spec-row"><span className="spec-label">Requirement</span><span className="meta-quiet">Android 10+ (arm64-v8a)</span></div>
                  <div className="spec-row"><span className="spec-label">Package</span><span className="meta-quiet">SayDone-Remote-0.1.0.apk</span></div>
                </div>
              </div>
              <a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost" style={{ width: "fit-content" }}>
                Download Android .apk ↗
              </a>
            </article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Build integrity</span>
          <h2 className="section-h2">Verify every installer with SHA-256.</h2>
          <p className="section-sub">
            Every release on GitHub includes a signed SHA256SUMS.txt manifest next to
            the binaries so you can verify file integrity before installing.
          </p>
          <pre className="code-block">{SHA_SNIPPET}</pre>
          <div style={{ marginTop: "24px", display: "flex", alignItems: "center", gap: "10px" }}>
            <ShieldIcon size={16} />
            <span className="meta-quiet">100% auditable source · MIT License · Zero telemetry</span>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
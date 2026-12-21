import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { GitHubIcon, ShieldIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Security & Privacy — Zero Telemetry & Hardware Safety Gate",
  description:
    "How SayDone protects your computer: 0 bytes telemetry, OS-level password masking, Chat-Header Lock for messengers, Hardware Safety Gate with Esc×2 Kill Switch, and MIT open-source code.",
  alternates: { canonical: `${SITE.url}/security` },
};

export default function SecurityPage() {
  return (
    <main>
      <SiteHeader bordered active="security" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">SECURITY ARCHITECTURE · ZERO TRUST BY DEFAULT</span>
          <h1 className="page-title">Power over your OS. Guarded at the hardware layer.</h1>
          <p className="page-lead">
            A voice agent with access to your screen and apps must earn trust through
            verifiable engineering, not promises. SayDone is MIT open source, collects
            0 bytes of telemetry, and enforces hard structural gates before any
            irreversible action.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Hardware Safety Gate &amp; Esc × 2 Kill Switch</span></h2><p className="panel-body">Sending messages, deleting files, submitting forms, or touching payment screens automatically pause at the Safety Gate. SayDone reads the exact action aloud and waits for explicit spoken confirmation. Double-pressing <code>Esc</code> terminates execution at the OS input hook level instantly.</p></div><div className="meta-quiet">NON-BYPASSABLE LOCAL GUARD</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Chat-Header Lock for Messengers</span></h2><p className="panel-body">Before typing into Telegram, WhatsApp, Viber, iMessage, Slack, or Discord, SayDone reads the active chat title from the native Accessibility / UIA tree and locks to that exact recipient. If a popup or focus change occurs, typing halts immediately.</p></div><div className="meta-quiet">ZERO WRONG-CHAT SENDS</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>OS-Level Password Masking</span></h2><p className="panel-body">Secure fields (<code>AXSecureTextField</code> on macOS, password controls on Windows UIA, and browser <code>type=&quot;password&quot;</code>) are redacted before any prompt or vision fallback is constructed. API keys stay strictly inside macOS Keychain or Windows Credential Manager.</p></div><div className="meta-quiet">ZERO CREDENTIAL EXPOSURE</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>0 Bytes Telemetry &amp; Local SQLite Memory</span></h2><p className="panel-body">No analytics SDKs, no crash uploaders, no cloud voice logging. Your Show Once macros, cron schedules, and session memory stay in a local SQLite file on your disk. Pair with local Ollama for 100% air-gapped operation.</p></div><div className="meta-quiet">100% LOCAL-FIRST</div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">OPEN-SOURCE AUDITABILITY</span>
          <h2 className="section-h2">Inspect every line under the MIT License.</h2>
          <p className="section-sub">Security researchers and power users can audit our OS drivers, Safety Gate hooks, and E2EE Phone Remote bridge directly on GitHub.</p>
          <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
            <GitHubIcon size={16} /><span>Inspect Repository on GitHub ↗</span>
          </a>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
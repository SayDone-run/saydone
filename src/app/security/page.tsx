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
          <span className="eyebrow">Security architecture, zero trust by default</span>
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
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Hardware Safety Gate &amp; Esc × 2 Kill Switch</span></h2><p className="panel-body">Sending messages, deleting files, submitting forms, or touching payment screens automatically pause at the Safety Gate. SayDone reads the exact action aloud and waits for explicit spoken confirmation. Double-pressing <code>Esc</code> terminates execution at the OS input hook level instantly.</p></div><div className="meta-quiet">Local guard that cannot be bypassed</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Chat-Header Lock for Messengers</span></h2><p className="panel-body">Before typing into Telegram, WhatsApp, Viber, iMessage, Slack, or Discord, SayDone reads the active chat title from the native Accessibility / UIA tree and locks to that exact recipient. If a popup or focus change occurs, typing halts immediately.</p></div><div className="meta-quiet">No messages sent to the wrong chat</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>OS-Level Password Masking</span></h2><p className="panel-body">Secure fields (<code>AXSecureTextField</code> on macOS, password controls on Windows UIA, and browser <code>type=&quot;password&quot;</code>) are redacted before any prompt or vision fallback is constructed. API keys stay strictly inside macOS Keychain or Windows Credential Manager.</p></div><div className="meta-quiet">Passwords are never exposed</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>0 Bytes Telemetry &amp; Local SQLite Memory</span></h2><p className="panel-body">No analytics SDKs, no crash uploaders, no cloud voice logging. Your Show Once macros, cron schedules, and session memory stay in a local SQLite file on your disk. Pair with local Ollama for 100% air-gapped operation.</p></div><div className="meta-quiet">Fully local-first</div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Smart screen vision, scoped by design</span>
          <h2 className="section-h2">Sees only what you allow. Stops when in doubt.</h2>
          <div className="grid-2">
            <article className="panel"><div><h3 className="panel-title"><ShieldIcon size={18} /><span>App-Scoped Capture &amp; Fail-Closed</span></h3><p className="panel-body">When Smart Screen Vision is used, capture targets only the application window you explicitly permitted — never the full desktop. If window access is denied, the target window cannot be identified unambiguously, or focus moves to another app, SayDone fails closed: it stops immediately, captures nothing, and tells you why.</p></div><div className="meta-quiet">Never captures the full desktop</div></article>
            <article className="panel"><div><h3 className="panel-title"><ShieldIcon size={18} /><span>Built-In Sensitive-App Blocklist</span></h3><p className="panel-body">Banking apps, crypto wallets, payment checkouts, password managers, OS keychain dialogs, and 2FA / biometric screens are never read, captured, or clicked. When one comes into focus, SayDone enters the <code>Blocked</code> state and hands control back to you.</p></div><div className="meta-quiet">Hard pause on blocked apps</div></article>
          </div>
          <div className="sec-table-wrap">
            <table className="sec-table">
              <thead><tr><th scope="col">What leaves your device</th><th scope="col">What never leaves your device</th></tr></thead>
              <tbody><tr>
                <td><p>Only to the model endpoint <em>you</em> configure — and nothing at all in local Ollama mode:</p><ul><li>Your spoken transcript / active task text</li><li>The scoped context needed for that single step (e.g. the permitted window)</li></ul></td>
                <td><ul><li>API keys (stored locally)</li><li>Passwords and masked OS fields</li><li>Banking, wallet and 2FA screens</li><li>Full-desktop screenshots</li><li>Usage telemetry, analytics, crash logs — 0 bytes to SayDone servers</li></ul></td>
              </tr></tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Open-source auditability</span>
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
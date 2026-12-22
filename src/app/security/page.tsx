import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE } from "@/data/site";
import { GitHubIcon, ShieldIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Security & Privacy — Confirm Guard & Sensitive-Site Blocking",
  description:
    "How SayDone protects your computer: confirmation before send, delete or pay, blocking of banking, wallet, payment, password and 2FA pages, a separate browser profile, no analytics code, and MIT open-source code.",
  alternates: { canonical: `${SITE.url}/security` },
};

export default function SecurityPage() {
  return (
    <main>
      <SiteHeader bordered active="security" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Security architecture, fail-closed by default</span>
          <h1 className="page-title">Power over your computer. Guarded by design.</h1>
          <p className="page-lead">
            A voice agent with access to your screen and apps must earn trust through
            verifiable engineering, not promises. SayDone is MIT open source, has no
            analytics code and no SayDone server, and stops for your approval before
            irreversible actions.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="grid-2">
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Confirm Guard</span></h2><p className="panel-body">Before SayDone sends, deletes or pays, it stops and shows the exact action on an Approve / Cancel card. Approve and it continues from the same step; Cancel and nothing is sent or changed. A double-<code>Esc</code> instant stop is coming soon.</p></div><div className="meta-quiet">Works today</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Chat-Header Lock for Messengers</span></h2><p className="panel-body">Planned: before typing into Telegram, WhatsApp, Viber, Slack or Discord, SayDone will read the active chat title and lock to that exact recipient, stopping if focus changes. Messenger sending is not available yet.</p></div><div className="meta-quiet">Coming soon</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>Password &amp; 2FA Field Protection</span></h2><p className="panel-body">In the browser, password, PIN, card security code and 2FA fields (<code>type=&quot;password&quot;</code>, matching autocomplete and names) are shown to the model only as a protected placeholder, and SayDone refuses to click or type into them. API keys are encrypted with your operating system&apos;s secure storage.</p></div><div className="meta-quiet">Works today in Chrome</div></article>
            <article className="panel"><div><h2 className="panel-title"><ShieldIcon size={18} /><span>No Analytics &amp; Separate Browser Profile</span></h2><p className="panel-body">The app has no analytics SDK and no crash uploader, and there is no SayDone server. SayDone uses its own persistent Chrome profile, separate from your personal one, and a Clear data button in Settings erases it. With Ollama or LM Studio, the model runs on your computer.</p></div><div className="meta-quiet">Works today</div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Smart screen vision, scoped by design · Coming soon</span>
          <h2 className="section-h2">Sees only what you allow. Stops when in doubt.</h2>
          <div className="grid-2">
            <article className="panel"><div><h3 className="panel-title"><ShieldIcon size={18} /><span>App-Scoped Capture &amp; Fail-Closed</span></h3><p className="panel-body">Planned design: when Smart Screen Vision ships, capture will target only the application window you explicitly permitted — never the full desktop. If window access is denied, the target window cannot be identified unambiguously, or focus moves to another app, SayDone will fail closed: it will stop, capture nothing, and tell you why.</p></div><div className="meta-quiet">Coming soon</div></article>
            <article className="panel"><div><h3 className="panel-title"><ShieldIcon size={18} /><span>Built-In Sensitive-Site Blocklist</span></h3><p className="panel-body">Banking, crypto wallet, payment checkout, password manager and 2FA pages are blocked in the browser today: SayDone enters the <code>Blocked</code> state and hands control back to you. The same blocklist for native apps comes with native-app control.</p></div><div className="meta-quiet">Works today in Chrome</div></article>
          </div>
          <div className="sec-table-wrap">
            <table className="sec-table">
              <thead><tr><th scope="col">What leaves your device</th><th scope="col">What never leaves your device</th></tr></thead>
              <tbody><tr>
                <td><p>Only to the model endpoint <em>you</em> configure (with Ollama or LM Studio, that is your own computer):</p><ul><li>Your request and task text</li><li>The page context needed for that step, with protected fields replaced by placeholders</li></ul></td>
                <td><ul><li>API keys (encrypted locally, sent only to the provider they belong to)</li><li>Password, PIN and 2FA field contents</li><li>Banking, wallet and 2FA pages (blocked)</li><li>Usage analytics and crash logs (there is no SayDone server)</li></ul></td>
              </tr></tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Open-source auditability</span>
          <h2 className="section-h2">Inspect every line under the MIT License.</h2>
          <p className="section-sub">Security researchers and power users can audit the browser engine, blocklist and Confirm Guard directly on GitHub.</p>
          <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="btn-white">
            <GitHubIcon size={16} /><span>Inspect Repository on GitHub ↗</span>
          </a>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
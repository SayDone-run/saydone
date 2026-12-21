import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/data/site";

export const metadata: Metadata = {
  title: "Docs & 1-Minute Quick Start — SayDone",
  description:
    "Set up SayDone in 60 seconds: connect OpenAI, Claude, Grok, Gemini, DeepSeek, or local Ollama, configure Chat-Header Lock for messengers, record Show Once macros, and enable Screen Watcher.",
  alternates: { canonical: `${SITE.url}/docs` },
};

const howToJsonLd = {
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: "How to set up SayDone voice operating layer in 1 minute",
  step: [
    { "@type": "HowToStep", name: "Install SayDone", text: "Download SayDone .dmg for macOS or .exe for Windows and grant native Accessibility permission." },
    { "@type": "HowToStep", name: "Connect any AI model or local Ollama", text: "Add an API key for OpenAI, Claude, Grok, Gemini, or DeepSeek — or select local Ollama at http://localhost:11434 for $0 offline operation." },
    { "@type": "HowToStep", name: "Pick a cosmic voice and tone", text: "Select from 11 cosmic voices (such as Nova or Zenith) and set Polite, Direct, or Unfiltered mode." },
    { "@type": "HowToStep", name: "Speak naturally", text: "Use voice commands, Show Once macros, or Screen Watcher alerts with Hardware Safety Gate confirmations." },
  ],
};

const CONFIG_TOML = [
  "# Example ~/.saydone/config.toml (local-first defaults)",
  "[model]",
  "provider = \"ollama\"               # openai | anthropic | xai | gemini | deepseek | ollama",
  "base_url = \"http://127.0.0.1:11434\"",
  "name = \"qwen2.5:14b\"",
  "",
  "[voice]",
  "profile = \"nova\"                  # lyra | nova | vega | astra | kael | orion | zenith ...",
  "tone = \"direct\"                   # polite | direct | unfiltered",
  "barge_in_ms = 150",
  "",
  "[safety]",
  "chat_header_lock = true",
  "mask_password_fields = true",
  "kill_switch = \"DoubleEsc\"",
].join("\n");

export default function DocsPage() {
  return (
    <main>
      <JsonLd data={howToJsonLd} />
      <SiteHeader bordered active="docs" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">DOCUMENTATION · QUICK START</span>
          <h1 className="page-title">Up and running in sixty seconds.</h1>
          <p className="page-lead">
            Connect any cloud model or local Ollama, enable 4-tier background OS
            control, and start running parallel tasks, Screen Watcher alerts, and
            Show Once voice macros.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">01 · QUICK START</span>
          <h2 className="section-h2">Four steps from download to full-duplex control.</h2>
          <div className="grid-2" style={{ marginTop: "32px" }}>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>STEP 01</div><h3 className="panel-title">Install &amp; Grant Accessibility</h3><p className="panel-body">Install the native macOS <code>.dmg</code> or Windows <code>.exe</code>. Grant Accessibility (macOS) or UI Automation (Windows) so SayDone can operate apps in the background without moving your mouse cursor.</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>STEP 02</div><h3 className="panel-title">Choose Your Model (Zero Lock-In)</h3><p className="panel-body">Enter an API key for OpenAI, Anthropic Claude, xAI Grok, Google Gemini, or DeepSeek — stored only in your OS keychain — or pick local <strong>Ollama / LM Studio</strong> for 100% offline $0 operation.</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>STEP 03</div><h3 className="panel-title">Select Voice &amp; Character</h3><p className="panel-body">Pick any of the 11 cosmic voices (Lyra, Nova, Vega, Astra, Kael, Orion, Zenith, Vektor, Atlas, Kronos, Solon) or clone your own voice locally. Toggle Polite, Direct, or Unfiltered tone anytime.</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>STEP 04</div><h3 className="panel-title">Pair Phone Remote (Optional)</h3><p className="panel-body">Open <code>app.saydone.run</code> on iPhone or Android and scan the QR code in desktop settings to establish an end-to-end encrypted remote voice bridge.</p></div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">02 · MODEL CONFIGURATION</span>
          <h2 className="section-h2">Local Ollama or any frontier provider.</h2>
          <p className="section-sub">Switch providers per task or keep everything strictly on localhost.</p>
          <pre className="code-block">{CONFIG_TOML}</pre>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">03 · POWER WORKFLOWS</span>
          <h2 className="section-h2">Show Once Macros, Screen Watcher &amp; Parallel Tasks.</h2>
          <div className="grid-3" style={{ marginTop: "32px" }}>
            <article className="panel"><div><h3 className="panel-title">Show Once → Voice Macro</h3><p className="panel-body">Say &ldquo;Record macro: Weekly Export.&rdquo; Perform the click or app sequence once. SayDone stores the semantic AX/UIA steps in local SQLite so you can replay it by voice or on a cron schedule.</p></div></article>
            <article className="panel"><div><h3 className="panel-title">Screen Watcher</h3><p className="panel-body">Say &ldquo;Tell me out loud when the build finishes, when Alex replies in Slack, or when the chart crosses 95k.&rdquo; SayDone watches only the target region locally and speaks only on trigger.</p></div></article>
            <article className="panel"><div><h3 className="panel-title">Messenger Safety Setup</h3><p className="panel-body">WhatsApp, Telegram, Viber, iMessage, Slack, and Discord run with Chat-Header Lock enabled by default. Learn more on our <Link href="/security" style={{ textDecoration: "underline" }}>Security page</Link>.</p></div></article>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
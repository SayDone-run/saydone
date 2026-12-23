import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/data/site";
import { AVAILABLE_FEATURES, SOON_FEATURES, SOON_TEXT, isAvailable } from "@/data/features";

export const metadata: Metadata = {
  title: "Docs & Quick Start — SayDone",
  description:
    "Set up SayDone: choose a model (Ollama, LM Studio, Gemini, Groq, OpenRouter, GitHub Models, OpenAI, Claude, xAI Grok or a custom URL), pick a voice and tone, and control Chrome, apps and files by voice. See what works today and what is coming soon.",
  alternates: { canonical: `${SITE.url}/docs` },
};

const howToJsonLd = {
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: "How to set up SayDone",
  step: [
    { "@type": "HowToStep", name: "Get SayDone", text: "Download the installer for Windows or Linux from saydone.run/download. The macOS installer is coming soon." },
    { "@type": "HowToStep", name: "Choose a model", text: "Pick Ollama or LM Studio on your computer, a free cloud tier such as Google Gemini or Groq, or add your own OpenAI, Claude or xAI Grok key. Keys are encrypted with your operating system's secure storage." },
    { "@type": "HowToStep", name: "Pick a voice and tone", text: "Replies use your system voice, or an OpenAI voice with your own key. Choose Polite, Direct or Unfiltered tone." },
    { "@type": "HowToStep", name: "Speak or type a task", text: "Ask SayDone to work in Chrome, open apps or organize files. Approve or cancel on the confirmation card before anything is sent, deleted or paid." },
  ],
};

const PROVIDERS = [
  "# Built-in provider presets (choose in Settings)",
  "ollama        http://127.0.0.1:11434                 qwen2.5:7b",
  "lmstudio      http://127.0.0.1:1234/v1               local-model",
  "gemini        generativelanguage.googleapis.com      gemini-3.1-flash-lite   # tested end to end",
  "groq          api.groq.com/openai/v1                 llama-3.3-70b-versatile",
  "openrouter    openrouter.ai/api/v1                   meta-llama/llama-3.3-70b-instruct:free",
  "github        models.inference.ai.azure.com          gpt-4o-mini",
  "openai        api.openai.com/v1                      gpt-4o",
  "anthropic     api.anthropic.com/v1                   claude-sonnet-4-5",
  "xai           api.grok.com/v1                          grok-4.7",
  "custom        any OpenAI-compatible URL",
].join("\n");

export default function DocsPage() {
  const installers = isAvailable("installers");
  return (
    <main>
      <JsonLd data={howToJsonLd} />
      <SiteHeader bordered active="docs" />

      <section className="page-hero">
        <div className="wrap">
          <span className="eyebrow">Documentation and quick start</span>
          <h1 className="page-title">Up and running, step by step.</h1>
          <p className="page-lead">
            Choose a model, pick a voice and tone, and let SayDone work in Chrome,
            your apps and your files. It asks before anything is sent, deleted or paid.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Quick start</span>
          <h2 className="section-h2">Four steps from setup to voice control.</h2>
          <div className="grid-2" style={{ marginTop: "32px" }}>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>Step 1</div><h3 className="panel-title">Get SayDone</h3><p className="panel-body">{installers ? <>Download the installer for Windows or Linux from <Link href="/download" style={{ textDecoration: "underline" }}>Download</Link>. The macOS installer is coming soon.</> : <>Public installers for macOS, Windows and Linux are {SOON_TEXT.toLowerCase()}. The source code is on <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>GitHub</a>.</>} On macOS, allow microphone access when asked.</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>Step 2</div><h3 className="panel-title">Choose Your Model</h3><p className="panel-body">Pick <strong>Ollama</strong> or <strong>LM Studio</strong> on your computer, a free cloud tier (Google Gemini, Groq, OpenRouter, GitHub Models), or your own OpenAI, Claude or xAI Grok key. Keys are encrypted with your operating system&apos;s secure storage. Multi-step commands were tested with the free Gemini tier; the others are supported but not yet tested end to end.</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>Step 3</div><h3 className="panel-title">Pick a Voice &amp; Tone</h3><p className="panel-body">Without extra setup, SayDone answers through your system voice (macOS <code>say</code>, Windows speech, or espeak-ng / speech-dispatcher on Linux). With your own OpenAI key, choose an OpenAI voice. The 18 new SayDone voices are coming to the app. Set Polite, Direct or Unfiltered tone anytime. Speech recognition uses your OpenAI or Groq key, or a <code>whisper-cli</code> you install yourself.</p></div></article>
            <article className="panel"><div><div className="meta-quiet" style={{ marginBottom: "10px" }}>Step 4</div><h3 className="panel-title">Ask, Then Approve</h3><p className="panel-body">Press <code>Alt+Space</code> (<code>Option+Space</code> on Mac) to open SayDone and ask for a task: &ldquo;Open the pricing page and read me the plans&rdquo;, &ldquo;Group my tabs&rdquo;, &ldquo;Sort my Downloads folder&rdquo;. Before sending, deleting or paying, SayDone shows a confirmation card and continues from the same step after you approve.</p></div></article>
          </div>
        </div>
      </section>

      <section className="section" id="install">
        <div className="wrap">
          <span className="eyebrow">Installation</span>
          <h2 className="section-h2">Install on Windows or Linux.</h2>
          <p className="section-sub">Files are on the <Link href="/download" style={{ textDecoration: "underline" }}>Download page</Link>. The macOS installer is coming soon.</p>
          <div className="grid-2">
            <article className="panel"><div><h3 className="panel-title">Windows 10 or 11, 64-bit</h3><ol className="panel-body install-steps">
              <li>Press Download for Windows and open <code>SayDone-Windows.exe</code>.</li>
              <li>If a blue warning appears, choose <strong>More info</strong>, then <strong>Run anyway</strong>. SayDone has no paid signature yet.</li>
              <li>Follow the installer and open SayDone from the Start menu.</li>
              <li>Press <code>Alt+Space</code> to call SayDone. Allow the microphone if Windows asks.</li>
            </ol></div></article>
            <article className="panel"><div><h3 className="panel-title">Ubuntu, Debian, Mint</h3><ol className="panel-body install-steps">
              <li>Download the <code>.deb</code> file.</li>
              <li>Open a terminal in that folder and run <code>sudo apt install ./SayDone-Linux.deb</code></li>
              <li>For control of apps and for speech, run <code>sudo apt install xdotool wmctrl xclip espeak-ng</code></li>
              <li>Open SayDone from the app menu. App control needs an X11 session.</li>
            </ol></div></article>
            <article className="panel"><div><h3 className="panel-title">Other Linux systems</h3><ol className="panel-body install-steps">
              <li>Download the AppImage.</li>
              <li>In its folder run <code>chmod +x SayDone-Linux.AppImage</code></li>
              <li>Start it with <code>./SayDone-Linux.AppImage</code>. If it asks for FUSE, install <code>libfuse2</code>.</li>
            </ol></div></article>
            <article className="panel"><div><h3 className="panel-title">First launch, on any system</h3><ol className="panel-body install-steps">
              <li>Open Settings and choose a model: Ollama on your computer, or a cloud provider with your key.</li>
              <li>Speech recognition is built in and works without internet or a key. With your OpenAI key, SayDone uses OpenAI and falls back to the built-in one when you are offline.</li>
              <li>Turn on Dry run mode if you want to see the steps before anything really happens.</li>
              <li>Start small: &ldquo;Open example.com and read it to me&rdquo;.</li>
            </ol></div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Model configuration</span>
          <h2 className="section-h2">Local models or your own provider.</h2>
          <p className="section-sub">Choose a preset in Settings, or point SayDone at any OpenAI-compatible URL.</p>
          <pre className="code-block">{PROVIDERS}</pre>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Feature status</span>
          <h2 className="section-h2">What works today and what is coming soon.</h2>
          <div className="grid-2" style={{ marginTop: "32px" }}>
            <article className="panel"><div><h3 className="panel-title">Works today</h3><ul className="panel-body" style={{ paddingLeft: "18px", margin: 0 }}>{AVAILABLE_FEATURES.map((f) => <li key={f.label}>{f.label}</li>)}</ul></div></article>
            <article className="panel"><div><h3 className="panel-title">{SOON_TEXT}</h3><ul className="panel-body" style={{ paddingLeft: "18px", margin: 0 }}>{SOON_FEATURES.map((f) => <li key={f.label}>{f.label}</li>)}</ul></div></article>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Power workflows · {SOON_TEXT}</span>
          <h2 className="section-h2">Show Once Macros, Screen Watcher &amp; Parallel Tasks.</h2>
          <div className="grid-3" style={{ marginTop: "32px" }}>
            <article className="panel"><div><h3 className="panel-title">Show Once → Voice Macro</h3><p className="panel-body">Planned: show SayDone a click sequence once and replay it by voice or on a schedule. {SOON_TEXT}.</p></div></article>
            <article className="panel"><div><h3 className="panel-title">Screen Watcher</h3><p className="panel-body">Planned: &ldquo;Tell me out loud when the build finishes.&rdquo; SayDone would watch only the region you choose and speak on the trigger. {SOON_TEXT}.</p></div></article>
            <article className="panel"><div><h3 className="panel-title">Messenger Safety</h3><p className="panel-body">Planned: messenger sending with Chat-Header Lock. {SOON_TEXT}. Read how today&apos;s protections work on the <Link href="/security" style={{ textDecoration: "underline" }}>Security page</Link>.</p></div></article>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

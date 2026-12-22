import Link from "next/link";

const ITEMS: { q: string; a: string }[] = [
  { q: "Do I need an API key?", a: "Not necessarily. SayDone supports Ollama and LM Studio on your computer and free cloud tiers such as Google Gemini and Groq, or your own OpenAI, Claude or xAI Grok key. Multi-step commands were tested with the free Gemini tier." },
  { q: "What leaves my computer?", a: "There is no SayDone server and no analytics code in the app. Your request and the page context it needs go straight to the model provider you choose. With Ollama or LM Studio the model runs on your computer." },
  { q: "Will it take over my mouse?", a: "In Chrome, no: SayDone works through the page structure in its own browser profile instead of moving your mouse. Control of native apps is coming soon." },
  { q: "How do I stop it?", a: "Click Cancel on the confirmation card and nothing is sent or changed. Interrupting by voice and a double-Esc stop are coming soon." },
  { q: "Will it send, delete, or buy things without asking?", a: "No. SayDone stops before sending, deleting or paying and shows an Approve / Cancel card, then continues from the same step. Banking, wallet, payment, password and 2FA pages are blocked." },
  { q: "Which platforms does SayDone support?", a: "The desktop app is built for macOS, Windows and Linux; our end-to-end tests run on Linux and macOS first. The Android app and Drive Mode are coming soon." },
  { q: "How do I install it?", a: "Download the installer for Windows or Linux from the Download page. No account or login is required. The macOS installer is coming soon." },
];

export function HomeFaqSection() {
  return (
    <section className="section home-faq" aria-labelledby="home-faq-title">
      <div className="wrap">
        <span className="eyebrow">FAQ</span>
        <h2 id="home-faq-title" className="section-h2">Straight answers.</h2>
        <div className="hfaq-list">
          {ITEMS.map((it) => (
            <details key={it.q} className="hfaq-item">
              <summary>
                <span>{it.q}</span>
                <span className="hfaq-icon" aria-hidden="true" />
              </summary>
              <p>{it.a}</p>
            </details>
          ))}
        </div>
        <Link href="/faq" className="hfaq-more">Read the full FAQ →</Link>
      </div>
    </section>
  );
}

import Link from "next/link";

const ITEMS: { q: string; a: string }[] = [
  { q: "Do I need an API key?", a: "Bring your own key (BYOK) — OpenAI, Grok, Claude, Gemini, or DeepSeek. Or run 100% locally and free with Ollama / LM Studio, no key at all." },
  { q: "What leaves my computer?", a: "Zero telemetry and no SayDone cloud servers. Only the specific prompt and context you ask to process goes directly to the AI provider you configured — or nothing leaves at all with local Ollama." },
  { q: "Will it take over my mouse?", a: "No. SayDone works in the background through native OS APIs, Accessibility / UIA, browser CDP, and the local shell — without hijacking your cursor." },
  { q: "How do I stop it?", a: "Speak to interrupt (under 150 ms), press Esc twice for the Hardware Safety Gate, or click Cancel on the HUD." },
  { q: "Will it send, delete, or buy things without asking?", a: "Never. Confirm Guard pauses every destructive or outgoing action on a clear Approve / Cancel card, and banking, wallet, and 2FA apps are blocked by default." },
  { q: "Which platforms does SayDone support?", a: "v0.1: macOS (.dmg), Windows (.exe), Linux (.AppImage / .deb). v0.2: iPhone web app + Apple Shortcuts, Drive Mode, and a native Android .apk." },
  { q: "How do I install it?", a: "Download the free MIT open-source installer from /download or GitHub Releases — no account or login required." },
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

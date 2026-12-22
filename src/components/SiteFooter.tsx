import Link from "next/link";
import { SITE } from "@/data/site";
import { GitHubIcon, XIcon } from "./Icons";

const sv = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const RedditIcon = () => (<svg {...sv}><ellipse cx="12" cy="14" rx="7.5" ry="5" /><circle cx="18.5" cy="5.5" r="1.5" /><path d="M12 9l1.5-5 5 1.5" /><circle cx="9.3" cy="13.5" r="0.9" fill="currentColor" /><circle cx="14.7" cy="13.5" r="0.9" fill="currentColor" /><path d="M9.5 16.3c1.5 1 3.5 1 5 0" /></svg>);
const HNIcon = () => (<svg {...sv}><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M8.5 7.5l3.5 5.5 3.5-5.5M12 13v4" /></svg>);
const OpenAIMark = () => (<svg {...sv}><circle cx="12" cy="12" r="7.5" /><path d="M12 4.5v15M5.5 8.25l13 7.5M5.5 15.75l13-7.5" /></svg>);
const ClaudeMark = () => (<svg {...sv}><path d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6L6 18" /></svg>);
const GeminiMark = () => (<svg {...sv}><path d="M12 3c.8 4.6 4.4 8.2 9 9-4.6.8-8.2 4.4-9 9-.8-4.6-4.4-8.2-9-9 4.6-.8 8.2-4.4 9-9z" /></svg>);
const GrokMark = () => (<svg {...sv}><path d="M5 19L19 5M9 5h10v10" /></svg>);
const OllamaMark = () => (<svg {...sv}><path d="M8 20v-7c0-3 1.8-5 4-5s4 2 4 5v7M9 8.5V4.5M15 8.5V4.5" /><circle cx="10.5" cy="13" r="0.8" fill="currentColor" /><circle cx="13.5" cy="13" r="0.8" fill="currentColor" /></svg>);

const SOCIAL = [
  { href: "https://github.com/SayDone-run/saydone", label: "SayDone on GitHub", icon: <GitHubIcon size={18} /> },
  { href: "https://x.com/SayDoneRun", label: "SayDone on X (@SayDoneRun)", icon: <XIcon size={16} /> },
  { href: "https://www.reddit.com/user/saydonerun/", label: "SayDone on Reddit (u/saydonerun)", icon: <RedditIcon /> },
  { href: "https://news.ycombinator.com/user?id=saydonerun", label: "SayDone on Hacker News", icon: <HNIcon /> },
];
const WORKS = [
  { label: "OpenAI", icon: <OpenAIMark /> },
  { label: "Anthropic Claude", icon: <ClaudeMark /> },
  { label: "Google Gemini", icon: <GeminiMark /> },
  { label: "xAI Grok", icon: <GrokMark /> },
  { label: "Ollama", icon: <OllamaMark /> },
];

export function SiteFooter() {
  return (
    <footer className="footer-band">
      <div className="wrap">
        <div className="prism-card">
          <div className="domain-frame">
            <div className="domain-text">saydone.run</div>
          </div>
          <div className="prism-right">
            <h2>The Voice OS For Your Computer</h2>
            <p>
              Autonomous · Local-first · Cross-platform · Runs every model, every messenger, every workflow.
            </p>
            <Link href="/download" className="btn-cta-final">
              Download Free →
            </Link>
          </div>
        </div>

        <div className="foot-grid">
          <div className="foot-col">
            <div style={{ display: "inline-flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
              <img
                src="/assets/logo-dot-orbit-mark.png"
                alt="SayDone Dot Orbit mark"
                width={36}
                height={36}
                style={{ width: "36px", height: "36px", borderRadius: "6px", objectFit: "cover" }}
              />
              <span style={{ fontSize: "13px", fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--ink)" }}>
                SayDone
              </span>
            </div>
            <p style={{ fontSize: "14px", lineHeight: 1.6, color: "var(--ink-2)", maxWidth: "300px" }}>
              Open-source MIT voice operating layer for macOS, Windows, and Phone Remote. 0 bytes telemetry.
            </p>
          </div>

          <div className="foot-col">
            <div className="foot-col-title">Product</div>
            <ul>
              <li><Link href="/download">Download (.dmg · .exe · .apk)</Link></li>
              <li><Link href="/voices">11 Cosmic Voices</Link></li>
              <li><Link href="/docs">Docs &amp; Quick Start</Link></li>
              <li><Link href="/security">Security &amp; Safety Gate</Link></li>
              <li><Link href="/changelog">Changelog</Link></li>
            </ul>
          </div>

          <div className="foot-col">
            <div className="foot-col-title">Use Cases</div>
            <ul>
              <li><Link href="/use-cases/mac-voice-control">macOS Voice Control</Link></li>
              <li><Link href="/use-cases/windows-voice-control">Windows Voice Control</Link></li>
              <li><Link href="/use-cases/phone-remote">Phone Remote</Link></li>
              <li><Link href="/use-cases/messengers">Safe Messengers</Link></li>
              <li><Link href="/use-cases/local-ollama-voice-ai">Offline Ollama AI</Link></li>
            </ul>
          </div>

          <div className="foot-col">
            <div className="foot-col-title">Architecture &amp; Specs</div>
            <ul>
              <li><Link href="/faq">FAQ</Link></li>
              <li><a href="/llms.txt">llms.txt (AI Index)</a></li>
              <li><a href={SITE.releasesUrl} target="_blank" rel="noopener noreferrer">GitHub Releases</a></li>
              <li><a href={SITE.issuesUrl} target="_blank" rel="noopener noreferrer">Issues &amp; Roadmap</a></li>
            </ul>
          </div>
          <div className="foot-col">
            <div className="foot-col-title">Community</div>
            <ul>
              <li><a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer">GitHub · SayDone-run/saydone</a></li>
              <li><a href={SITE.xUrl} target="_blank" rel="noopener noreferrer">X · @SayDoneRun</a></li>
              <li><a href={SITE.redditUrl} target="_blank" rel="noopener noreferrer">Reddit · u/saydonerun</a></li>
              <li><a href={SITE.hnUrl} target="_blank" rel="noopener noreferrer">Hacker News · saydonerun</a></li>
            </ul>
          </div>
        </div>

        <div className="foot-tiles">
          <div className="foot-tile-group">
            <div className="foot-col-title">Community</div>
            <div className="foot-tile-row">
              {SOCIAL.map((x) => (
                <a key={x.href} href={x.href} target="_blank" rel="noopener noreferrer" className="foot-tile" aria-label={x.label} title={x.label}>{x.icon}</a>
              ))}
            </div>
          </div>
          <div className="foot-tile-group">
            <div className="foot-col-title">Works with</div>
            <div className="foot-tile-row">
              {WORKS.map((x) => (
                <span key={x.label} className="foot-tile foot-tile-static" role="img" aria-label={x.label} title={x.label}>{x.icon}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="foot-bar">
          <span>© SayDone · <a href={SITE.licenseUrl} target="_blank" rel="noopener noreferrer">MIT License</a> · Created by Viacheslav · <Link href="/security">Security &amp; Privacy</Link></span>
          <span className="foot-disclaimer">Not affiliated with OpenAI, Anthropic, Google, or xAI.</span>
        </div>
      </div>
    </footer>
  );
}

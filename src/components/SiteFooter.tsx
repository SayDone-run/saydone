import Link from "next/link";
import { SITE } from "@/data/site";
import { GitHubIcon, ShieldIcon, XIcon } from "./Icons";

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
            <div style={{ display: "inline-flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
              <img
                src="/assets/logo-dot-orbit.png"
                alt="SayDone Dot Orbit mark"
                width={24}
                height={24}
                style={{ width: "24px", height: "24px", borderRadius: "6px", objectFit: "cover" }}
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
            <div className="foot-col-title">Compare &amp; Specs</div>
            <ul>
              <li><Link href="/compare/saydone-vs-freefall">SayDone vs Freefall</Link></li>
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

        <div className="foot-bar">
          <span>SayDone · Built for local-first desktop autonomy</span>
          <div className="foot-icons">
            <a href={SITE.githubUrl} target="_blank" rel="noopener noreferrer" className="foot-icon-link">
              <GitHubIcon size={15} />
              <span>GitHub</span>
            </a>
            <a href={SITE.xUrl} target="_blank" rel="noopener noreferrer" className="foot-icon-link">
              <XIcon size={14} />
              <span>X</span>
            </a>
            <a href={SITE.licenseUrl} target="_blank" rel="noopener noreferrer" className="foot-icon-link">
              <ShieldIcon size={15} />
              <span>MIT License</span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

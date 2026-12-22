import Link from "next/link";
import { SITE } from "@/data/site";
import { GitHubIcon } from "./Icons";

export function SiteHeader({
  bordered = false,
  active,
}: {
  bordered?: boolean;
  active?: "voices" | "docs" | "security" | "download" | "faq";
}) {
  return (
    <header className={bordered ? "nav nav-bordered" : "nav"}>
      <div className="wrap nav-row">
        <Link href="/" className="logo" aria-label="SayDone Home">
          <img
            src="/assets/logo-dot-orbit-mark.png"
            className="brand-mark"
            alt="SayDone Dot Orbit mark"
            width={34}
            height={34}
            style={{
              width: "34px",
              height: "34px",
              borderRadius: "7px",
              objectFit: "cover",
              display: "block",
            }}
          />
          <span>SayDone</span>
        </Link>
        <nav aria-label="Primary">
          <ul className="nav-links">
            <li>
              <Link href="/voices" className={active === "voices" ? "active" : undefined}>
                Voices
              </Link>
            </li>
            <li>
              <Link href="/docs" className={active === "docs" ? "active" : undefined}>
                Docs
              </Link>
            </li>
            <li>
              <Link href="/security" className={active === "security" ? "active" : undefined}>
                Security
              </Link>
            </li>
            <li>
              <Link href="/download" className={active === "download" ? "active" : undefined}>
                Download
              </Link>
            </li>
            <li>
              <a
                href={SITE.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nav-github"
                aria-label="SayDone on GitHub"
              >
                <GitHubIcon size={15} />
                <span>GitHub</span>
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

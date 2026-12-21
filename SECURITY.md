# Security Policy

## Core Security Guarantees
- **0 bytes telemetry**: SayDone never sends analytics, crash dumps, or voice transcripts to external servers.
- **OS-level password masking**: Password fields are redacted before any model or vision fallback runs.
- **Chat-Header Lock**: Messengers verify the recipient header via native Accessibility / UIA before typing.
- **Hardware Safety Gate**: Irreversible actions pause for spoken confirmation; `Esc × 2` aborts immediately.

## Reporting a Vulnerability
Please report security issues privately via GitHub Security Advisories on `https://github.com/saydone-run/saydone/security/advisories` or email `security@saydone.run`.

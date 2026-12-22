# Security Policy

## Core Security Guarantees
- **0 bytes telemetry**: SayDone never sends analytics or crash dumps. Speech, requests and screenshots go to a cloud AI only if you connect one with your own key; with local models they stay on your computer.
- **OS-level password masking**: Password fields are redacted before any model or vision fallback runs.
- **Chat-Header Lock** (planned, not available yet): Messengers will verify the recipient header via native Accessibility / UIA before typing.
- **Hardware Safety Gate**: Irreversible actions pause for spoken confirmation; `Esc × 2` aborts immediately.

## Reporting a Vulnerability
Please report security issues privately via GitHub Security Advisories on `https://github.com/saydone-run/saydone/security/advisories` or email `security@saydone.run`.

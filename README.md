# SayDone (`saydone.run`)

> **Voice operating layer for Mac, Windows & Phone.**  
> MIT Open Source · Full-duplex `<150ms` barge-in · 4-tier background OS control · 11 Cosmic Voices · 0 bytes telemetry.

**Live:** https://saydone.run · **License:** MIT · **Deploy:** GitHub Pages (static export via `.github/workflows/deploy-pages.yml`)

## Website Architecture
This repository contains the official multi-page SEO + AEO/GEO website for **SayDone** (`https://saydone.run`), built with Next.js App Router (static SSG):

- `/` — Studio v3 monumental landing page
- `/download` — macOS `.dmg`, Windows `.exe`, Android `.apk`, Phone Remote (`app.saydone.run`), SHA-256 verification
- `/voices` — Interactive audio gallery of all 11 cosmic voices (`Lyra, Nova, Vega, Astra, Kael, Orion, Zenith, Vektor, Atlas, Kronos, Solon`) with real 48 kHz MP3 demos & Tone control (`Polite / Direct / Unfiltered`)
- `/docs` — 1-minute Quick Start, model setup (OpenAI, Claude, Grok, Gemini, DeepSeek, Ollama), Show Once macros, Screen Watcher
- `/security` — Zero-telemetry architecture, Chat-Header Lock, OS-level password masking, Hardware Safety Gate (`Esc × 2`)
- `/compare/saydone-vs-freefall` — Technical comparison matrix
- `/faq` — Direct Q&A with `FAQPage` JSON-LD
- `/changelog` — Release roadmap
- `/use-cases/*` — `mac-voice-control`, `windows-voice-control`, `phone-remote`, `messengers`, `local-ollama-voice-ai`
- SEO & AI Indexing: `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, Schema.org JSON-LD

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run start
```

## License
MIT License — see [LICENSE](./LICENSE).

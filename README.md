# SayDone (`saydone.run`)

> **Voice operating layer for Mac, Windows & Linux.**
> MIT open source · Open preview · Chrome control with Confirm Guard · Sensitive-site blocking · Your choice of model.

**Live:** https://saydone.run · **Created by:** Viacheslav · **License:** MIT · **Deploy:** GitHub Pages (static export via `.github/workflows/deploy-pages.yml`)

## Works today
- Chrome control through page structure: open pages, read, click, type, scroll, manage tabs
- Multi-step commands; tested end to end on Linux with the free Google Gemini tier
- Confirmation before send, delete or pay, then resume from the same step
- Blocking of banking, crypto wallet, payment, password manager and 2FA pages, and of password, PIN, card security code and 2FA fields
- Separate persistent browser profile with a Clear data button
- Open and focus apps, clipboard, notifications, media keys
- List, search and organize local files
- Spoken replies through the system voice (macOS say, Windows speech, espeak-ng or speech-dispatcher on Linux)
- OpenAI voices using your own OpenAI key in the desktop app
- Polite, Direct and Unfiltered reply tone
- Supported model providers: Ollama, LM Studio, Groq, Google Gemini, OpenRouter, GitHub Models, OpenAI, Anthropic Claude, xAI Grok, custom OpenAI-compatible URL (only Gemini free tier tested end to end so far)
- Speech recognition through your OpenAI or Groq key, or a whisper-cli you install
- Public installers for Windows and Linux with checksums (not signed with a paid certificate)

## Coming soon
- Public installer for macOS
- Clicking and typing inside native apps (macOS Accessibility / Windows UI Automation)
- Smart Screen Vision
- Messenger sending with Chat-Header Lock
- Interrupting by voice (Silero VAD) and double-Esc instant stop
- Bundled offline speech recognition
- Wake word
- Show Once macros, Screen Watcher, parallel tasks, scheduled routines
- 18 new SayDone voices in the desktop app (previews on the website: Mira, Stella, Kira, Aurora, Elara, Selena, Diana, Carina, Leo, Max, Rigel, Orpheus, Sirius, Altair, Draco, Regulus, Antares and Perseus)
- Voice clone
- Android app and Drive Mode

## Feature status on the website
All "Coming soon" labels, download buttons and status lists read from one file: `src/data/features.ts`.
To launch a feature, change its `status` from `"soon"` to `"available"` there. Plain-text files (`public/llms.txt`, `public/llms-full.txt`, this README) list the same status by hand and should be updated at the same time.

## Website Architecture
Next.js App Router, static export:

- `/` — landing page
- `/download` — Windows and Linux installers; macOS and Android coming soon
- `/voices` — 18 AI-generated voices with MP3 previews: English and Russian (normal, emotional, quiet or whispered) and a short greeting in further languages, chosen from one list and Polite / Direct / Unfiltered tone
- `/docs` — Quick Start, model setup, feature status
- `/security` — Confirm Guard, sensitive-site and protected-field blocking, separate browser profile, no analytics code
- `/faq` — Q&A with `FAQPage` JSON-LD
- `/changelog` — releases and what is coming soon
- `/use-cases/*` — `mac-voice-control`, `windows-voice-control`, `phone-remote`, `messengers`, `local-ollama-voice-ai`
- SEO & AI indexing: `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, Schema.org JSON-LD

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

## License
MIT License — see [LICENSE](./LICENSE).

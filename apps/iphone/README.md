# SayDone for iPhone (Test Version)

First local browser test version of SayDone for iPhone (no Apple Developer account, no API keys, no network calls, no telemetry).

Both installable packages are built from the same shared page script (`src/`):

1. **Orion WebExtension** (`dist/saydone-orion-extension.zip`, also packaged as `.xpi`) — Manifest V3 content script only, zero extra permissions.
2. **Safari Userscript** (`dist/saydone.user.js`) — for the free [Userscripts](https://github.com/quoid/userscripts) Safari extension.

## Capabilities
- Draggable 40 px Orbit Core micro-dot sphere (44 px tap target) at the page edge, respecting safe areas.
- Local Russian and English command parser: scroll (up/down/top/bottom), tap named button or link, type into named field, open site, search, go back, read page aloud (`speechSynthesis`), stop.
- Disambiguation picker when several elements match.
- Target outline with uniform padding and side placement so the sphere never covers the target.
- iOS keyboard microphone for dictation; in-panel mic button is shown only if `SpeechRecognition` is actually available.

## Safety (enforced locally)
- Inactive on banking, crypto-wallet, payment, and password-manager sites.
- Never reads, fills, or clicks password, one-time-code (OTP/2FA), or payment card fields.
- Requires an explicit tap to confirm before submit, send, post, purchase, or delete actions.

## Build & Test
```bash
npm run build
npm run test:unit
npm run test:browser
```

## Known Limits
- Not yet tested on a physical iPhone or inside Orion iOS (verified in Playwright WebKit at 390×844, Playwright Chromium, and desktop Chromium with the unpacked extension).
- Local rule-based command parser only (no LLM or cloud voice in this test build).
- Cross-origin iframes and closed Shadow DOM elements on third-party sites are not accessible to a page script.

MIT License — Viacheslav.

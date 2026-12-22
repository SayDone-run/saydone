# SayDone Desktop (v0.1)

Open-source voice OS layer for **macOS** and **Windows** — minimal floating obsidian HUD with the living 60fps **Orbit Core**, instant `<150ms` barge-in, 4-tier native OS execution, and deterministic **Confirm** safety cards.

## Architecture

- **`src/renderer/`** — React + TypeScript + Vite floating HUD (`OrbitCoreCanvas`, `HudPill`, `ConfirmCard`, `SettingsDrawer`).
- **`src/main/llm/provider.ts`** — Unified streaming client for **Local Ollama** (free offline) and **BYOK** cloud models (xAI Grok, OpenAI, Anthropic Claude, OpenRouter).
- **`src/main/voice/pipeline.ts`** — Full-duplex voice session controller with VAD and `<150ms` barge-in cancellation.
- **`src/main/os/engine.ts`** — 4-Tier Native OS Engine:
  1. **Tier 1:** Native OS APIs (Accessibility / AppleScript / PowerShell window & app control)
  2. **Tier 2:** Safe Filesystem & Browser automation
  3. **Tier 3:** Smart Screen Vision (`desktopCapturer` + multimodal fallback with password masking)
  4. **Tier 4:** Deterministic `Confirm` Policy Guard (`src/main/os/confirmGuard.ts`)
- **`src/main/ipc/bridge.ts` + `src/main/preload.ts`** — Strictly typed `contextIsolation: true`, `nodeIntegration: false` IPC bridge with local `safeStorage` key encryption.

## Local Development

```bash
cd apps/desktop
npm install
npm run typecheck
npm test
npm run build
```

## Packaging (.dmg & .exe)

```bash
# macOS (arm64 + x64 unsigned ad-hoc .dmg)
npm run package:mac

# Windows (x64 NSIS .exe)
npm run package:win
```

CI builds both installers automatically via `.github/workflows/desktop-release.yml` on `workflow_dispatch` or any `v*` tag.

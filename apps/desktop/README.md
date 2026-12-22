# SayDone Desktop (v0.1)

Open-source voice OS layer for **macOS**, **Windows**, and **Linux** — minimal monochrome floating HUD with the living 60fps **Orbit Core**, instant `<150ms` Web Audio VAD barge-in, 4-tier native OS execution, and deterministic **Confirm** safety cards.

## Architecture

- **`src/renderer/`** — React + TypeScript + Vite floating HUD (`OrbitCoreCanvas`, `HudPill`, `ConfirmCard`, `SettingsDrawer`, plus `audio/voiceClient.ts` for real `MediaRecorder` + `AudioContext` VAD barge-in).
- **`src/main/llm/provider.ts`** — Unified streaming client & tool-execution loop (`runAgentTurn`) for **Local Ollama** (free offline) and **BYOK** cloud models (xAI Grok, OpenAI, Anthropic Claude, OpenRouter).
- **`src/main/voice/pipeline.ts` + `adapters.ts`** — Full-duplex voice session controller with real Whisper STT (bundled offline model in `localWhisper.ts`, OpenAI API with a key, `whisper-cli` fallback), real TTS (OpenAI TTS + macOS `say` / Windows SpeechSynthesizer / Linux `espeak-ng`), and `<150ms` `AbortSignal` barge-in cancellation.
- **`src/main/os/engine.ts`** — 4-Tier Native OS Engine across **macOS, Windows, and Linux**:
  1. **Tier 1:** Native OS APIs — macOS (`open`, `osascript`, `pbcopy`/`pbpaste`), Windows (`powershell` `Start-Process`, Win32 foreground window, clipboard, toast), Linux (`xdg-open`, `wmctrl`/`xdotool`, `wl-copy`/`xclip`, `notify-send`).
  2. **Tier 2:** Safe Filesystem (`fs_list`, `fs_search`, `fs_organize`, `fs_read_preview`) & Browser automation.
  3. **Tier 3:** Smart Screen Vision (`desktopCapturer` + multimodal fallback with password masking).
  4. **Tier 4:** Deterministic `Confirm` Policy Guard (`src/main/os/confirmGuard.ts`) with strict path-traversal and protected-directory blocks.
- **`src/main/ipc/bridge.ts` + `src/main/preload.ts`** — Strictly typed `contextIsolation: true`, `nodeIntegration: false` IPC bridge with local `safeStorage` key encryption.

## Local Development

```bash
cd apps/desktop
npm install
npm run typecheck
npm test
npm run build
```

## Packaging (.dmg, .exe, .AppImage, .deb)

```bash
# macOS (arm64 + x64 unsigned ad-hoc .dmg)
npm run package:mac

# Windows (x64 NSIS .exe)
npm run package:win

# Linux (x64 .AppImage + .deb)
npm run package:linux
```

CI builds all 3 platforms automatically via `.github/workflows/desktop-release.yml` on `workflow_dispatch` or any `v*` tag.

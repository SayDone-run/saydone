export interface FaqItem {
  q: string;
  a: string;
  category: "General" | "Security & Privacy" | "Models & Cost" | "Voices & Platforms";
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    category: "General",
    q: "What is SayDone?",
    a: "SayDone is an open-source (MIT) voice operating layer for macOS, Windows, and Phone Remote (app.saydone.run). It lets you control desktop apps, messengers, browsers, and workflows by voice in the background without stealing your mouse cursor, with <150ms full-duplex barge-in.",
  },
  {
    category: "General",
    q: "How is SayDone different from built-in Apple Voice Control or Windows Voice Access?",
    a: "Instead of simple dictation or click-by-voice overlays, SayDone runs natively on macOS, Windows, and Phone Remote (iPhone PWA + Android APK). It uses a 4-tier background OS control stack (Accessibility/UIA + Browser CDP + Shell + Smart Vision fallback), supports parallel tasks, Screen Watcher alerts, Show Once voice macros, Chat-Header Lock for messengers, 11 cosmic voices + voice cloning, and works with any AI model including 100% offline Ollama.",
  },
  {
    category: "General",
    q: "Does SayDone steal my mouse cursor while working?",
    a: "No. SayDone prioritizes native OS Accessibility APIs (AXUIElement on macOS, UI Automation on Windows), Browser CDP, and local shell scripts so it operates quietly in the background while you keep typing or designing.",
  },
  {
    category: "General",
    q: "What is <150ms barge-in?",
    a: "Full-duplex barge-in means you can interrupt SayDone mid-sentence without pressing a hotkey. Local Silero VAD and acoustic echo cancellation detect your voice in under 150 milliseconds and immediately yield.",
  },
  {
    category: "Security & Privacy",
    q: "Does SayDone send telemetry or record my screen to the cloud?",
    a: "No. SayDone collects 0 bytes of telemetry. Your macros, history, and settings are stored in local on-disk SQLite. When using local Ollama mode, zero bytes leave your computer.",
  },
  {
    category: "Security & Privacy",
    q: "How does SayDone prevent sending a message to the wrong person?",
    a: "SayDone enforces Chat-Header Lock: it verifies the active recipient header directly from the OS Accessibility tree before typing, reads back the recipient, attachment, and text aloud, and pauses at the Hardware Safety Gate until you explicitly confirm. Double-pressing Esc aborts immediately.",
  },
  {
    category: "Security & Privacy",
    q: "Can SayDone see my passwords?",
    a: "No. Password fields are masked at the OS level before any context or vision fallback is inspected, and API keys are stored only in your local system keychain.",
  },
  {
    category: "Models & Cost",
    q: "Is SayDone free? Which AI models are supported?",
    a: "SayDone itself is 100% free and MIT open source. You bring your own API key (OpenAI, Anthropic Claude, xAI Grok, Google Gemini, DeepSeek) or run completely offline at $0/month using Ollama or LM Studio.",
  },
  {
    category: "Voices & Platforms",
    q: "What voices come with SayDone?",
    a: "SayDone includes 11 original next-generation cosmic voices — Lyra, Nova, Vega, Astra (female) and Kael, Orion, Zenith, Vektor, Atlas, Kronos, Solon (male) — plus local 48 kHz custom voice cloning and a character switch between Polite, Direct, and Unfiltered modes.",
  },
  {
    category: "Voices & Platforms",
    q: "How does Phone Remote (app.saydone.run) work?",
    a: "Scan a QR code in the desktop app to pair your iPhone (PWA at app.saydone.run) or Android device (.apk or PWA). Voice commands travel over an end-to-end encrypted tunnel to your Mac or Windows machine, execute locally, and stream the spoken reply back to your phone.",
  },
];

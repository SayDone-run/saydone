export interface UseCasePage {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  headline: string;
  lead: string;
  highlights: { title: string; body: string }[];
  workflow: { step: string; command: string; result: string }[];
  specs: { label: string; value: string }[];
}

export const USE_CASES: Record<string, UseCasePage> = {
  "mac-voice-control": {
    slug: "mac-voice-control",
    title: "Voice Control for macOS",
    metaTitle: "macOS Voice Control & Background AI Agent — SayDone",
    metaDescription:
      "Control macOS hands-free without losing your mouse cursor. SayDone uses native Apple Accessibility API, <150ms barge-in, and local Ollama or cloud models.",
    eyebrow: "Use case for macOS",
    headline: "Native voice control for Mac that never hijacks your cursor.",
    lead: "Built directly on macOS Accessibility (AXUIElement), AppleScript, Shell, and Browser CDP. Keep working in Figma or Xcode while SayDone operates Mail, Finder, Slack, and Chrome in the background.",
    highlights: [
      {
        title: "AXUIElement Background Layer",
        body: "Reads native macOS menus, buttons, and text fields directly from the accessibility tree instead of blindly clicking screenshots.",
      },
      {
        title: "Apple Silicon Native Speed",
        body: "Silero VAD, acoustic echo cancellation, and local Ollama models run natively on M1–M4 hardware with <150ms barge-in latency.",
      },
      {
        title: "OS-Level Password Masking",
        body: "Secure text inputs (AXSecureTextField) are stripped before any model or vision fallback ever sees the screen.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Export the latest invoice from Mail to Finance and rename it Q4-2026.pdf.”",
        result: "Reads Mail attachment via Accessibility + filesystem move without stealing focus.",
      },
      {
        step: "02",
        command: "“Watch my Xcode build and tell me out loud if it fails.”",
        result: "Screen Watcher monitors the build bar silently and speaks only on completion or error.",
      },
      {
        step: "03",
        command: "“Stop — switch to Direct mode and run my Deploy Preview macro.”",
        result: "Interrupts mid-sentence in <150ms and triggers your local Show Once macro.",
      },
    ],
    specs: [
      { label: "Platform", value: "macOS 14+ (Apple Silicon & Intel)" },
      { label: "Installer", value: "Signed .dmg + SHA-256" },
      { label: "OS Driver", value: "AXUIElement + CDP + Shell + Vision" },
      { label: "Kill Switch", value: "Hardware Esc × 2" },
    ],
  },
  "windows-voice-control": {
    slug: "windows-voice-control",
    title: "Voice Control for Windows",
    metaTitle: "Windows Voice Control & Background AI OS Layer — SayDone",
    metaDescription:
      "Full-duplex voice control for Windows 11 and 10 via native UI Automation (UIA), PowerShell, and Browser CDP. Faster and deeper than built-in Windows Voice Access.",
    eyebrow: "Use case for Windows",
    headline: "Full-duplex voice automation for Windows 11 & 10.",
    lead: "While most AI voice tools are Mac-only, SayDone ships first-class Windows support powered by Microsoft UI Automation (UIA), PowerShell, and Chrome/Edge CDP — with background multi-tasking and zero telemetry.",
    highlights: [
      {
        title: "Native Microsoft UIA Tree",
        body: "Targets real Win32, WPF, UWP, and Electron controls reliably across multi-monitor setups without cursor hijacking.",
      },
      {
        title: "Parallel Background Tasks",
        body: "Run file sorting, browser downloads, and terminal builds simultaneously while you stay in your active window.",
      },
      {
        title: "Offline GPU Acceleration",
        body: "Pair with local Ollama or LM Studio on NVIDIA CUDA or DirectML for $0 private voice operation.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Open the Q4 sheet in Excel, filter unpaid invoices, and summarize totals.”",
        result: "Inspects workbook via UIA / script layer and reads totals aloud in Zenith 48 kHz voice.",
      },
      {
        step: "02",
        command: "“Notify me when the Docker build finishes or throws a red error.”",
        result: "Screen Watcher tracks the terminal pane in the background without polling cloud APIs.",
      },
      {
        step: "03",
        command: "“Send the exported PDF to Anna on WhatsApp.”",
        result: "Verifies Chat-Header Lock on Anna, reads the message aloud, and waits for spoken confirm.",
      },
    ],
    specs: [
      { label: "Platform", value: "Windows 11 / 10 (64-bit)" },
      { label: "Installer", value: "Native .exe + SHA-256" },
      { label: "OS Driver", value: "UI Automation + PowerShell + CDP" },
      { label: "Telemetry", value: "0 bytes" },
    ],
  },
  "phone-remote": {
    slug: "phone-remote",
    title: "Control Your Computer From Your Phone",
    metaTitle: "Phone Remote — Control Your Mac or PC by Voice From Anywhere | SayDone",
    metaDescription:
      "Speak into your iPhone or Android via saydone.run/app or the Android APK. End-to-end encrypted commands execute on your desktop and reply by voice.",
    eyebrow: "Use case for Phone Remote",
    headline: "Your entire desktop, one voice command away from your phone.",
    lead: "Step away from your desk without losing momentum. Open saydone.run/app on iPhone or Android (or install the native Android .apk), speak naturally, and your Mac or Windows machine executes over an E2EE tunnel and replies aloud.",
    highlights: [
      {
        title: "End-to-End Encrypted Bridge",
        body: "Commands, voice audio, and status replies are encrypted between your phone and your own computer. Zero cloud storage of transcripts.",
      },
      {
        title: "Instant QR Pairing",
        body: "Scan one QR code inside the desktop app to link iPhone Safari PWA or Android .apk in under 15 seconds.",
      },
      {
        title: "Same Safety Gate on Mobile",
        body: "Irreversible actions still pause for spoken confirmation — even when triggered from miles away.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Check if the client emailed the signed contract and save it to Legal.”",
        result: "Desktop checks Mail, saves attachment locally, and replies to your phone in Nova voice.",
      },
      {
        step: "02",
        command: "“Run my Morning Deploy macro and tell me the preview URL.”",
        result: "Executes local workflow on your workstation and reads back the result.",
      },
      {
        step: "03",
        command: "“Pause everything.”",
        result: "Immediately triggers the remote Safety Gate abort.",
      },
    ],
    specs: [
      { label: "iPhone / Web", value: "saydone.run/app (PWA)" },
      { label: "Android", value: "Native .apk + PWA" },
      { label: "Transport", value: "End-to-End Encrypted Relay" },
      { label: "Setup Time", value: "<15 seconds via QR" },
    ],
  },
  messengers: {
    slug: "messengers",
    title: "Safe Voice Control for Messengers",
    metaTitle: "Voice Control for Telegram, WhatsApp, Slack & Viber — SayDone",
    metaDescription:
      "Dictate, attach files, and reply across Telegram, WhatsApp, Viber, iMessage, Slack, and Discord with Chat-Header Lock and spoken confirmation before sending.",
    eyebrow: "Use case for messengers",
    headline: "Hands-free messaging that can never send to the wrong chat.",
    lead: "Sending a message to the wrong person is the #1 fear with voice automation. SayDone solves it structurally with Chat-Header Lock and a mandatory spoken read-back at the Safety Gate.",
    highlights: [
      {
        title: "Chat-Header Lock",
        body: "Before typing a single character, SayDone verifies the active chat header via the OS Accessibility tree. If focus shifts or a notification pops up, typing halts immediately.",
      },
      {
        title: "Spoken Draft Read-Back",
        body: "SayDone reads back the recipient, attachment name, and message text aloud. Nothing leaves your computer until you say Confirm.",
      },
      {
        title: "6 Major Messengers",
        body: "Works cleanly across Telegram, WhatsApp, Viber, iMessage, Slack, and Discord desktop apps.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Reply to Alex in Telegram with Q4.pdf and say we are ready for Friday.”",
        result: "Opens Alex, verifies header == 'Alex', attaches Q4.pdf, drafts message.",
      },
      {
        step: "02",
        command: "SayDone reads back: “Telegram locked to Alex. Q4.pdf attached. Confirm send?”",
        result: "Holds at the Hardware Safety Gate.",
      },
      {
        step: "03",
        command: "“Confirm” (or press Esc × 2 to cancel).",
        result: "Sends immediately and logs locally in your private SQLite history.",
      },
    ],
    specs: [
      { label: "Supported Apps", value: "Telegram, WhatsApp, Viber, iMessage, Slack, Discord" },
      { label: "Recipient Guard", value: "Chat-Header Lock (AX / UIA)" },
      { label: "Send Gate", value: "Mandatory Spoken Confirm" },
      { label: "Abort", value: "Esc × 2 or Cancel" },
    ],
  },
  "local-ollama-voice-ai": {
    slug: "local-ollama-voice-ai",
    title: "100% Offline Local Voice AI with Ollama",
    metaTitle: "Offline Local Voice AI Agent with Ollama ($0/mo) — SayDone",
    metaDescription:
      "Run a full desktop voice assistant completely offline at $0/month. Pair SayDone with Ollama or LM Studio, local Silero VAD, and private on-disk SQLite memory.",
    eyebrow: "Use case for local offline AI",
    headline: "100% offline voice operating layer. $0 per month.",
    lead: "No API subscriptions, no cloud transcripts, no vendor lock-in. Connect SayDone to Ollama or LM Studio on localhost and keep every spoken word, screen inspection, and macro inside your own machine.",
    highlights: [
      {
        title: "Zero Cloud Dependency",
        body: "Silero VAD, Whisper/local STT, Ollama LLM reasoning, and local 48 kHz TTS run end-to-end on your Mac or PC without internet access.",
      },
      {
        title: "Private SQLite Memory",
        body: "Your voice macros, cron routines, and preferences live in a single local SQLite database you own and can inspect anytime.",
      },
      {
        title: "Hybrid When You Want It",
        body: "Route routine desktop commands to local Ollama ($0) and switch to Claude, OpenAI, Grok, or Gemini for heavy reasoning with one setting.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "Install Ollama and pull your preferred local model (e.g. llama3.3 or qwen2.5).",
        result: "SayDone auto-detects http://localhost:11434 in one click.",
      },
      {
        step: "02",
        command: "Enable Offline Mode in SayDone Settings.",
        result: "All outbound network requests are disabled; 0 bytes leave localhost.",
      },
      {
        step: "03",
        command: "Speak naturally with <150ms barge-in and local cosmic voices.",
        result: "Private, instant desktop voice control at $0 recurring cost.",
      },
    ],
    specs: [
      { label: "Local Runtimes", value: "Ollama, LM Studio, llama.cpp" },
      { label: "Recurring Cost", value: "$0 / month" },
      { label: "Memory Store", value: "Local on-disk SQLite" },
      { label: "License", value: "MIT Open Source" },
    ],
  },
};

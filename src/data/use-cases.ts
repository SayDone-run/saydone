import type { FeatureId } from "./features";

export interface UseCasePage {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  eyebrow: string;
  /** When set, the whole page describes a feature that may not be available yet. */
  feature?: FeatureId;
  headline: string;
  lead: string;
  highlights: { title: string; body: string; soon?: FeatureId }[];
  workflow: { step: string; command: string; result: string; soon?: FeatureId }[];
  specs: { label: string; value: string }[];
}

export const USE_CASES: Record<string, UseCasePage> = {
  "mac-voice-control": {
    slug: "mac-voice-control",
    title: "Voice Control for macOS",
    metaTitle: "macOS Voice Control & AI Agent — SayDone",
    metaDescription:
      "Control Chrome, apps and files on your Mac by voice. SayDone works through the page structure, asks before sending, deleting or paying, and supports local Ollama or your own model key.",
    eyebrow: "Use case for macOS",
    headline: "Voice control for Mac that asks before it acts.",
    lead: "SayDone controls Chrome through the page structure in its own browser profile, opens and focuses apps, works with your files and answers out loud. Clicking inside native Mac apps through Accessibility is coming soon.",
    highlights: [
      {
        title: "Chrome Without Your Mouse",
        body: "Opens pages, reads them, clicks, types, scrolls and manages tabs through the page structure, in a separate Chrome profile you can clear anytime.",
      },
      {
        title: "Native Mac Apps",
        body: "Opening and focusing apps works today. Clicking and typing inside native apps through the macOS Accessibility API is planned.",
        soon: "nativeAppControl",
      },
      {
        title: "Protected Fields & Sites",
        body: "Refuses password, PIN, card security code and 2FA fields, and blocks banking, wallet, payment and password manager sites.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Sort my Downloads folder.”",
        result: "Moves files into folders by type and tells you what it did.",
      },
      {
        step: "02",
        command: "“Open the pricing page and fill in the contact form.”",
        result: "Fills the form in Chrome, then stops on a confirmation card before sending.",
      },
      {
        step: "03",
        command: "“Watch my build and tell me out loud if it fails.”",
        result: "Planned Screen Watcher: speaks only on completion or error.",
        soon: "screenWatcher",
      },
    ],
    specs: [
      { label: "Platform", value: "macOS (Apple Silicon & Intel)" },
      { label: "Installer", value: "Coming soon" },
      { label: "Works in", value: "Chrome, apps, files" },
      { label: "Confirm", value: "Before send, delete or pay" },
    ],
  },
  "windows-voice-control": {
    slug: "windows-voice-control",
    title: "Voice Control for Windows",
    metaTitle: "Windows Voice Control & AI Agent — SayDone",
    metaDescription:
      "Voice control for Windows 10 and 11: SayDone controls Chrome through the page structure, opens apps, organizes files and asks before sending, deleting or paying.",
    eyebrow: "Use case for Windows",
    headline: "Voice automation for Windows 11 & 10.",
    lead: "SayDone controls Chrome through the page structure, opens and focuses apps with PowerShell, works with your files and answers through the Windows system voice. Clicking inside native apps through UI Automation is coming soon.",
    highlights: [
      {
        title: "Chrome Without Your Mouse",
        body: "Opens pages, reads them, clicks, types, scrolls and manages tabs through the page structure, in a separate Chrome profile you can clear anytime.",
      },
      {
        title: "Native Windows Apps",
        body: "Opening and focusing apps works today. Clicking and typing inside Win32, WPF and UWP apps through Microsoft UI Automation is planned.",
        soon: "nativeAppControl",
      },
      {
        title: "Asks Before It Acts",
        body: "Before sending, deleting or paying, SayDone shows an Approve / Cancel card and continues from the same step after you approve.",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Group my Chrome tabs.”",
        result: "Groups your open tabs by topic in SayDone's browser profile.",
      },
      {
        step: "02",
        command: "“Find the invoice PDF from last week.”",
        result: "Searches your local folders and reads back what it found.",
      },
      {
        step: "03",
        command: "“Click Export in the Settings window.”",
        result: "Planned native-app control through UI Automation.",
        soon: "nativeAppControl",
      },
    ],
    specs: [
      { label: "Platform", value: "Windows 10 / 11 (x64)" },
      { label: "Installer", value: "Free download" },
      { label: "Works in", value: "Chrome, apps, files" },
      { label: "Confirm", value: "Before send, delete or pay" },
    ],
  },
  "phone-remote": {
    slug: "phone-remote",
    title: "Android App",
    metaTitle: "SayDone for Android (Coming Soon)",
    metaDescription:
      "A SayDone Android app that sends your voice commands to SayDone on your computer, with Drive Mode, is planned. It is not available yet.",
    eyebrow: "Use case for Android",
    feature: "android",
    headline: "Your computer, from your pocket.",
    lead: "Planned: an Android app that sends your voice commands to SayDone on your computer and plays back the spoken answer, plus a hands-free Drive Mode. It is not available yet.",
    highlights: [
      {
        title: "Voice From Your Phone",
        body: "Speak a task on your phone; your computer does the work and answers out loud.",
        soon: "android",
      },
      {
        title: "Drive Mode",
        body: "A hands-free mode for the car with short spoken answers.",
        soon: "android",
      },
      {
        title: "Same Confirmations",
        body: "Anything that sends, deletes or pays will still wait for your approval.",
        soon: "android",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Read me the latest messages from my team.”",
        result: "Planned: your computer reads them and replies by voice on the phone.",
        soon: "android",
      },
      {
        step: "02",
        command: "“Find a coffee place on my route.”",
        result: "Planned Drive Mode: a short spoken answer.",
        soon: "android",
      },
    ],
    specs: [
      { label: "Platform", value: "Android" },
      { label: "Status", value: "Coming soon" },
    ],
  },
  messengers: {
    slug: "messengers",
    title: "Safe Messengers",
    metaTitle: "Voice Messaging with Chat-Header Lock (Coming Soon) — SayDone",
    metaDescription:
      "Planned: send messages in Telegram, WhatsApp, Viber, Slack and Discord by voice, locked to the verified chat and confirmed before sending. Not available yet.",
    eyebrow: "Use case for messengers",
    feature: "messengers",
    headline: "The right chat, every time.",
    lead: "Planned: SayDone will draft messages by voice, lock to the verified chat header before typing, and wait for your approval before sending. Messenger sending is not available yet.",
    highlights: [
      {
        title: "Chat-Header Lock",
        body: "Reads the active chat title and stops if the recipient or focus changes.",
        soon: "messengers",
      },
      {
        title: "Confirm Before Sending",
        body: "The same Approve / Cancel card that protects browser actions today.",
      },
      {
        title: "Works With Your Apps",
        body: "Telegram, WhatsApp, Viber, Slack and Discord desktop apps.",
        soon: "messengers",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "“Tell Alex in Telegram I'm running ten minutes late.”",
        result: "Planned: drafts the message in Alex's chat and asks you to confirm.",
        soon: "messengers",
      },
      {
        step: "02",
        command: "“Confirm.”",
        result: "Planned: sends only after the chat header is verified again.",
        soon: "messengers",
      },
    ],
    specs: [
      { label: "Status", value: "Coming soon" },
      { label: "Confirm", value: "Before every send" },
    ],
  },
  "local-ollama-voice-ai": {
    slug: "local-ollama-voice-ai",
    title: "Local Ollama Voice AI",
    metaTitle: "Local Voice AI with Ollama & LM Studio — SayDone",
    metaDescription:
      "Run SayDone with a model on your own computer through Ollama or LM Studio, with no API key. Free, open source and MIT licensed.",
    eyebrow: "Use case for local models",
    headline: "Your model, on your own computer.",
    lead: "SayDone supports Ollama and LM Studio as model providers, so the model runs on your computer with no API key. Speech recognition currently uses your OpenAI or Groq key or a whisper-cli you install; bundled offline speech recognition is coming soon.",
    highlights: [
      {
        title: "Ollama & LM Studio",
        body: "Built-in presets for Ollama (http://127.0.0.1:11434) and LM Studio (http://127.0.0.1:1234/v1), plus any OpenAI-compatible custom URL. Supported; our end-to-end tests so far used the free Gemini tier.",
      },
      {
        title: "System Voice Replies",
        body: "Replies are spoken through your computer's system voice, with no cloud speech service needed.",
      },
      {
        title: "Bundled Offline Speech Recognition",
        body: "Speech recognition built into the app, with no key and no internet.",
        soon: "offlineSpeech",
      },
    ],
    workflow: [
      {
        step: "01",
        command: "Install Ollama and pull a model such as qwen2.5:7b.",
        result: "Select Ollama in SayDone Settings.",
      },
      {
        step: "02",
        command: "“Summarise this page.”",
        result: "The model runs on your computer; SayDone reads the answer aloud with the system voice.",
      },
    ],
    specs: [
      { label: "Cost", value: "Free" },
      { label: "Providers", value: "Ollama · LM Studio · custom URL" },
      { label: "API key", value: "Not needed" },
    ],
  },
};

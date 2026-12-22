import { SOON_TEXT, withStatus } from "./features";

export interface FaqItem {
  q: string;
  a: string;
  category: "General" | "Security & Privacy" | "Models & Cost" | "Voices & Platforms";
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    category: "General",
    q: "What is SayDone?",
    a: "SayDone is an open-source (MIT) voice assistant for macOS, Windows and Linux, currently an open preview. Today it controls Chrome through the page structure (open, read, click, type, scroll, tabs), runs multi-step commands, opens and focuses apps, uses the clipboard and notifications, lists, searches and organizes local files, and answers out loud.",
  },
  {
    category: "General",
    q: "What does SayDone not do yet?",
    a: `Clicking and typing inside native apps, Smart Screen Vision, sending in messengers, interrupting by voice, a wake word, bundled offline speech recognition, Show Once macros, Screen Watcher, parallel tasks, scheduled routines, voice cloning, the Android app and the macOS installer. These are marked "${SOON_TEXT}" across this site.`,
  },
  {
    category: "General",
    q: "Does SayDone take over my mouse cursor?",
    a: "In Chrome, no: SayDone works through the browser's page structure in its own browser profile, not by moving your mouse. Control of native apps through Accessibility and UI Automation is coming soon.",
  },
  {
    category: "General",
    q: "How do I stop it?",
    a: `Press Cancel on a confirmation card, and nothing is sent or changed. ${withStatus("killSwitch", "A double-Esc instant stop")} and ${withStatus("bargeIn", "interrupting by voice").toLowerCase()} are planned.`,
  },
  {
    category: "Security & Privacy",
    q: "Does SayDone send telemetry?",
    a: "The app contains no analytics or crash-reporting code, and there is no SayDone server. Your request and the page context needed for it go to the model provider you choose. With a local Ollama or LM Studio model, the model runs on your computer.",
  },
  {
    category: "Security & Privacy",
    q: "Will it send, delete or pay without asking?",
    a: "No. Before sending, deleting or paying, SayDone stops and shows a confirmation card. If you approve, it continues from the same step; if you cancel, nothing is sent or changed.",
  },
  {
    category: "Security & Privacy",
    q: "Can SayDone see my passwords?",
    a: "SayDone refuses to read, click or type into password, PIN, card security code and 2FA fields, and blocks banking, crypto wallet, payment and password manager sites. API keys are encrypted with your operating system's secure storage.",
  },
  {
    category: "Models & Cost",
    q: "Is SayDone free? Which AI models are supported?",
    a: "SayDone is free and MIT open source. It supports Ollama and LM Studio on your computer, free cloud tiers (Groq, Google Gemini, OpenRouter, GitHub Models), your own OpenAI, Anthropic Claude or xAI Grok key, or any compatible custom URL. Multi-step commands were tested with the Google Gemini free tier; the other providers are supported but not yet tested end to end.",
  },
  {
    category: "Voices & Platforms",
    q: "What voices come with SayDone?",
    a: `Without extra setup, SayDone answers through your computer's system voice. With your own OpenAI key, it can use OpenAI voices. The 18 new SayDone voices (Mira, Stella, Kira, Aurora, Elara, Selena, Diana, Carina, Leo, Max, Rigel, Orpheus, Sirius, Altair, Draco, Regulus, Antares and Perseus) can be heard on the Voices page and are coming to the desktop app. Polite, Direct and Unfiltered tones are available. ${withStatus("voiceClone", "Your own voice clone")}.`,
  },
  {
    category: "Voices & Platforms",
    q: "Is there a phone app?",
    a: `Not yet. An Android app is planned (${SOON_TEXT}).`,
  },
];

/**
 * Every text of the website, in English. This is the source that the other languages are translated from:
 * `dictionaries/<code>.json` holds the same keys, and any key missing there falls back to the English here.
 *
 * Rules for the strings:
 * - plain text only, no HTML;
 * - `{name}` marks a place that the page fills in (a number, a link, a code sample): keep it as written;
 * - brand and product names (SayDone, Chrome, Ollama, OpenAI, voice names such as Mira) are not translated.
 */
export const en = {
  meta: {
    /** <title> of the home page and the name on shared cards. */
    siteTitle: "SayDone — Open-Source AI Voice Assistant for Your Computer",
    /** The short summary search engines show under the title (they cut longer ones). */
    description:
      "Open-source voice assistant that controls your computer: Chrome, apps and files. It asks before it sends, deletes or pays. Free, with local or cloud AI.",
    /** The longer description of the app, read by search engines and AI assistants. */
    appDescription:
      "SayDone is an open-source (MIT) voice assistant for macOS, Windows and Linux, in open preview. It controls Chrome step by step, opens apps, works with your files, asks before sending, deleting or paying, and supports local Ollama or your own model key.",
    keywords: [
      "AI voice assistant",
      "voice assistant that controls your computer",
      "open source voice assistant",
      "macOS voice control",
      "Windows voice control",
      "AI voice desktop assistant",
      "local Ollama voice AI",
      "Chrome voice control",
      "SayDone",
      "open source MIT voice agent",
    ],
    ogImageAlt: "SayDone — AI voice assistant for your computer",
  },

  common: {
    soon: "Coming soon",
    stepLabel: "Step {n}",
    /** Name of the language menu, for the button and for screen readers. */
    language: "Language",
    languages: "Languages",
  },

  /** Shown for an address that does not exist. */
  notFound: {
    metaTitle: "Page not found",
    eyebrow: "Error 404",
    title: "This page does not exist.",
    lead: "The address may be mistyped, or the page has moved.",
    home: "Go to the home page",
  },

  nav: {
    homeAria: "SayDone Home",
    logoAlt: "SayDone Dot Orbit mark",
    primaryAria: "Primary",
    voices: "Voices",
    docs: "Docs",
    security: "Security",
    download: "Download",
    githubAria: "SayDone on GitHub",
  },

  footer: {
    ctaTitle: "The Voice OS For Your Computer",
    ctaText: "Open source · Your model · Asks before it acts · Mac, Windows and Linux.",
    ctaButton: "Get SayDone Free →",
    logoAlt: "SayDone Dot Orbit mark",
    blurb: "Open-source MIT voice assistant that works on your computer: macOS, Windows and Linux. Open preview.",
    productTitle: "Product",
    productDownload: "Download",
    productVoices: "18 Voices",
    productDocs: "Docs & Quick Start",
    productSecurity: "Security & Safety Gate",
    productChangelog: "Changelog",
    useCasesTitle: "Use Cases",
    useCaseMac: "macOS Voice Control",
    useCaseWindows: "Windows Voice Control",
    useCaseAndroid: "Android (coming soon)",
    useCaseMessengers: "Safe Messengers (coming soon)",
    useCaseLocal: "Local Ollama AI",
    specsTitle: "Architecture & Specs",
    specsFaq: "FAQ",
    specsLlms: "llms.txt (AI Index)",
    specsReleases: "GitHub Releases",
    specsIssues: "Issues & Roadmap",
    communityTitle: "Community",
    socialGithub: "SayDone on GitHub",
    socialX: "SayDone on X (@SayDoneRun)",
    socialReddit: "SayDone on Reddit (u/saydonerun)",
    socialHn: "SayDone on Hacker News",
    worksWithTitle: "Works with",
    license: "MIT License",
    createdBy: "Created by {name}",
    securityLink: "Security & Privacy",
    disclaimer: "Not affiliated with OpenAI, Anthropic, Google, or xAI.",
  },

  /** One line per feature, listed on the Docs page under "Works today" and "Coming soon". */
  features: {
    chromeControl: "Chrome control through page structure: open, read, click, type, scroll, tabs",
    multiStep: "Multi-step commands with the model you choose",
    confirmGuard: "Confirmation before send, delete or pay, then resume",
    sensitiveBlock: "Blocks banking, wallet, payment, password and 2FA pages and fields",
    browserProfile: "Separate persistent browser profile with a Clear data button",
    appsClipboard: "Open and focus apps, clipboard, notifications, media keys",
    localFiles: "List, search and organize local files",
    systemVoice: "Spoken replies through your system voice",
    toneModes: "Polite, Direct and Unfiltered reply tone",
    providers: "Ollama, LM Studio, QVAC, Groq, Gemini, OpenRouter, GitHub Models, OpenAI, Claude, xAI Grok, custom URL",
    studioVoices: "OpenAI voices with your own OpenAI key",
    installers: "Public installers for Windows and Linux with checksums",
    nativeAppControl: "Clicking and typing inside other programs on Windows and Linux",
    macNativeControl: "Clicking and typing inside native Mac apps (Accessibility)",
    screenVision: "Smart Screen Vision",
    messengers: "Sending in messengers with Chat-Header Lock",
    killSwitch: "Double-Esc instant stop",
    bargeIn: "Talk over SayDone to interrupt (Silero VAD)",
    offlineSpeech: "Bundled offline speech recognition",
    wakeWord: "Wake word",
    showOnce: "Show Once macros",
    screenWatcher: "Screen Watcher alerts",
    parallelTasks: "Parallel tasks",
    scheduling: "Scheduled routines",
    newVoices: "18 new SayDone voices in the desktop app",
    voiceClone: "Your own voice clone",
    android: "Android app and Drive Mode",
    macInstaller: "Public installer for macOS",
  },

  home: {
    hero: {
      /** The slogan. Use the saying your language already has for "no sooner said than done", not a word-for-word translation. */
      sub: "Say it. It's done.",
      lead: "The open-source AI voice assistant that works on your computer. It controls Chrome, opens apps, fills in forms and handles your files, and it asks before it sends, deletes or pays.",
      /** A small mark next to a system whose installer is not out yet. */
      soonMark: "soon",
      cta: "Get SayDone Free ↗",
      noAnalytics: "No analytics code",
      sculptureAlt: "Stacked prismatic smoked glass SayDone OS sculpture",
      voiceCommand: "“Fill in the contact form and send it”",
      confirm: "Confirm",
    },

    engine: {
      canvasLabel: "SayDone 3D halftone dot visualization",
      /** {approve} is the emphasised word below. */
      statement: "Your AI gets {approve}.",
      statementApprove: "eyes and hands",
      body: "SayDone reads web pages by their structure, so in Chrome it clicks, types and scrolls without moving your mouse, and it stops for your approval before anything is sent, deleted or paid. Native-app control, Smart Screen Vision and interrupting by voice are coming soon.",
      specs: [
        { value: "Chrome", label: "Open, read, click, type, scroll, tabs" },
        { value: "Voices", label: "System voice today, 18 new voices coming" },
        { value: "Confirm", label: "Before send, delete or pay" },
        { value: "No server", label: "No analytics code, no SayDone cloud" },
      ],
    },

    glass: {
      title: "Built for every screen you touch.",
      platforms: {
        title: "Mac · Windows · Linux",
        desc: "One desktop app for macOS, Windows and Linux. Your computer does the work and reports back by voice. Installers for Windows and Linux are ready; macOS and Android are coming soon.",
        foot: "Windows and Linux installers",
        cta: "Explore →",
      },
      voices: {
        title: "18 New Voices",
        desc: "Eight women and ten men, each with a normal voice, emotion and a whisper. Listen here now; they are coming to the desktop app. Polite, Direct or Unfiltered tone. Voice clone coming soon.",
        foot: "Audition all 18 voices",
        cta: "Listen →",
      },
      messengers: {
        title: "Messengers, Safely",
        desc: "Planned for WhatsApp, Telegram, Viber, Slack and Discord: lock to the verified chat header before typing and confirm before sending. Not available yet.",
        foot: "Chat-Header Lock",
        cta: "Security →",
      },
      workflows: {
        title: "Parallel Tasks, Screen Watcher & Show Once",
        desc: "Planned: run several tasks at once, say “Tell me when the build finishes,” or show a click sequence once and replay it by voice or on a schedule. Not available yet.",
        foot: "Screen Watcher · Show Once · Schedules",
        cta: "Read Docs →",
      },
      models: {
        title: "Your Model. Even Free and Local.",
        desc: "Supports Ollama and LM Studio on your computer, free tiers from Gemini, Groq, OpenRouter and GitHub Models, or your own OpenAI, Claude or xAI Grok key. Tested end to end with the free Gemini tier.",
        foot: "Ollama · LM Studio · Gemini · Groq · OpenAI · Claude · Grok",
        cta: "Local models →",
      },
      layers: {
        title: "4-Tier Native OS Layer.",
        desc: "Browser page structure and local system tools work today. Accessibility / UI Automation for native apps and Smart Vision as a fallback are coming soon.",
        foot: "Browser and shell today · native apps soon",
        cta: "Architecture →",
      },
    },

    voices: {
      eyebrow: "New voices in {count} languages",
      title: "Two of our 18 voices. Tap to listen.",
      cta: "Hear all 18 voices →",
    },

    tiers: {
      aria: "4-Tier Native OS Layer",
      imageAlt: "Four stacked layers of optical glass",
      kicker: "Four-tier native OS layer",
      title: "Four layers. One voice.",
      items: [
        "Accessibility · UI Automation",
        "Background browser control",
        "Local shell",
        "Smart Vision fallback",
      ],
    },

    orbit: {
      /** Read by screen readers; {state} is one of the state names below. */
      canvasLabel: "Orbit Core companion: {state}",
      autoPreview: "· auto preview",
      kicker: "Orbit Core, your live companion",
      title: "Always know what SayDone is doing.",
      sub: "One quiet sphere of platinum micro-dots with subtle under-glass metallic glints that reflect every step — listening, thinking, acting, or waiting for your OK.",
      states: {
        idle: { name: "Idle", desc: "Ready when you speak." },
        listening: { name: "Listening", desc: "Hearing you live." },
        thinking: { name: "Thinking", desc: "Planning the next step." },
        executing: { name: "Executing", desc: "Working in your apps." },
        confirm: { name: "Confirm · Done", desc: "Asks for your OK first." },
        blocked: { name: "Blocked", desc: "Stops and tells you why." },
      },
    },

    demos: {
      eyebrow: "Live mini-demos",
      title: "Nothing leaves without your yes.",
      sub: "Browser and file workflows work today, with Confirm Guard before anything is sent. Demos marked as concept show features that are coming soon.",
      tabsAria: "Interactive demo scenarios",
      tabMessengers: "Messengers + Confirm",
      tabComputer: "Browser & Files",
      tabDrive: "Android + Drive Mode",
      messengers: {
        quote: "“Tell Alex: on my way, 10 mins”",
        /** The person in the example chat; use the same name as in the quote above. */
        contactName: "Alex",
        message: "On my way, 10 mins",
        draft: "Draft · waiting",
        sent: "Sent ✓",
        confirmLabel: "Confirm · Send reply?",
        approve: "Approve",
        cancel: "Cancel",
        kicker: "Messengers with confirmation · Concept demo, coming soon",
        title: "Drafts fast. Waits for your nod.",
        desc: "Planned: voice drafts your Telegram, WhatsApp or Slack reply, locks to the verified chat header and pauses on Confirm before anything sends.",
        pillLock: "Chat-Header Lock",
        pillConfirm: "Confirm",
      },
      computer: {
        tabDocs: "Docs",
        tabMail: "Mail",
        tabCalendar: "Cal",
        tabsBefore: "47 tabs",
        tabsAfter: "3 pinned",
        folderDownloads: "Downloads/",
        folderInvoices: "Invoices/",
        folderDecks: "Decks/",
        folderContracts: "Contracts/",
        apiPill: "Native OS API · 0.4s",
        kicker: "Your whole computer",
        title: "Browsers, folders & every app.",
        desc: "Groups your open Chrome tabs and sorts a messy Downloads folder into clean folders, without moving your mouse.",
        pillBrowser: "Browser CDP",
        pillFiles: "Local files",
      },
      drive: {
        prompt: "“Find an open pharmacy on the way to the airport”",
        place: "24h Central Pharmacy",
        placeMeta: "Open now · +4 min detour · 1.8 km",
        routeReady: "Route Ready",
        kicker: "Android and Drive Mode · Concept demo, coming soon",
        title: "Hands-free in your pocket & car.",
        desc: "Planned for Android: speak through your car mic for place search and route handoff to Google Maps, Waze, or your Tesla screen.",
        pillAndroid: "Android",
        pillDrive: "Drive Mode",
      },
    },

    platinum: {
      tag: "v0.1 open preview, MIT licence",
      caption: "One voice layer across every desktop workflow.",
      columns: [
        {
          title: "Speak",
          body: "Say what you need on your desktop and hear the answer out loud. Interrupting by voice and a wake word are coming soon.",
        },
        {
          title: "Operate",
          body: "Works in Chrome through the page structure, opens and focuses apps, and lists, searches and organizes your files. Native-app clicks are coming soon.",
        },
        {
          title: "Verify",
          body: "Refuses password, PIN and 2FA fields, blocks banking and wallet sites, and pauses for your approval before sending, deleting or paying. Cancel means nothing changes.",
        },
      ],
    },

    howItWorks: {
      eyebrow: "How it works",
      title: "Free and open.",
      sub: "No SayDone account, no subscription, no analytics code. Run your computer by voice.",
      steps: [
        {
          title: "Get it free",
          desc: "Open source under MIT. Download the installer for Windows or Linux; the Mac installer is coming soon.",
          tag: "MIT · Free",
        },
        {
          title: "Pick model & voice",
          desc: "Use a local Ollama or LM Studio model, a free cloud tier like Gemini, or your own key. Pick a reply tone: Polite, Direct or Unfiltered.",
          tag: "Bring your own key or local Ollama",
        },
        {
          title: "Speak naturally",
          desc: "Ask for a task in Chrome, your apps or your files. SayDone works step by step and answers out loud. Native-app clicks and screen vision are coming soon.",
          tag: "Chrome · Apps · Files",
        },
        {
          title: "Approve on Confirm",
          desc: "Before sending, deleting or paying, SayDone pauses on a clear Confirm card and continues only after you approve.",
          tag: "Approve or Cancel",
        },
      ],
    },

    models: {
      eyebrow: "Choose your model",
      title: "Works with the AI you already use.",
      sub: "There is no SayDone server in the middle of your prompts. Pick a provider in Settings and switch anytime. All of these are supported; end-to-end tests so far used the free Gemini tier.",
      tabsAria: "Model pricing tier",
      tabs: {
        "free-local": "Free · Local",
        "free-cloud": "Free · Cloud",
        "flagship-custom": "Flagship & Custom",
      },
      /** One line under each provider's name. */
      taglines: {
        ollama: "Runs the model on your own computer. No API key needed.",
        lmstudio: "OpenAI-compatible local server for GGUF & MLX models — no API key required.",
        qvac: "Tether's open-source kit for running AI on your own computer. No API key needed.",
        gemini: "Free API tier with tool calling. Multi-step Chrome commands were tested end to end with this model.",
        groq: "Ultra-low-latency Llama 3.3 70B inference that pairs cleanly with free Whisper STT.",
        openrouter: "One endpoint for free open-weights models such as Llama 3.3 and Qwen.",
        "github-models": "Free developer tier via your GitHub token with OpenAI-compatible chat completions.",
        openai: "Your own OpenAI key for GPT-4o and o3-mini with function calling.",
        anthropic: "Your own Anthropic key for Claude Sonnet 4.5.",
        xai: "Your own xAI key for Grok 4.7 with tool calling.",
        custom: "Point SayDone at any OpenAI-compatible local proxy, self-hosted vLLM, or private gateway.",
      },
      customName: "Custom OpenAI URL",
      costs: {
        freeLocal: "Free · Local",
        freeTier: "Free API tier",
        ownKey: "Your API key",
        ownKeyOptional: "Your API key (optional)",
      },
      capabilities: {
        toolCalling: "Tool Calling",
        local: "Local",
        cloud: "Cloud",
      },
      selected: "Selected",
      inspect: "Inspect →",
      previewKicker: "Quick Setup Preview",
      copy: "Copy config",
      copied: "Copied ✓",
      costLabel: "Cost",
      capabilitiesLabel: "Capabilities",
      defaultModelLabel: "Default Model",
      endpointLabel: "Endpoint URL",
    },

    faq: {
      eyebrow: "FAQ",
      title: "Straight answers.",
      items: [
        {
          q: "Do I need an API key?",
          a: "Not necessarily. SayDone supports Ollama and LM Studio on your computer and free cloud tiers such as Google Gemini and Groq, or your own OpenAI, Claude or xAI Grok key. Multi-step commands were tested with the free Gemini tier.",
        },
        {
          q: "What leaves my computer?",
          a: "There is no SayDone server and no analytics code in the app. Your request and the page context it needs go straight to the model provider you choose. With Ollama or LM Studio the model runs on your computer.",
        },
        {
          q: "Will it take over my mouse?",
          a: "In Chrome, no: SayDone works through the page structure in its own browser profile instead of moving your mouse. Control of native apps is coming soon.",
        },
        {
          q: "How do I stop it?",
          a: "Click Cancel on the confirmation card and nothing is sent or changed. Interrupting by voice and a double-Esc stop are coming soon.",
        },
        {
          q: "Will it send, delete, or buy things without asking?",
          a: "No. SayDone stops before sending, deleting or paying and shows an Approve / Cancel card, then continues from the same step. Banking, wallet, payment, password and 2FA pages are blocked.",
        },
        {
          q: "Which platforms does SayDone support?",
          a: "The desktop app is built for macOS, Windows and Linux; our end-to-end tests run on Linux and macOS first. The Android app and Drive Mode are coming soon.",
        },
        {
          q: "How do I install it?",
          a: "Download the installer for Windows or Linux from the Download page. No account or login is required. The macOS installer is coming soon.",
        },
      ],
      more: "Read the full FAQ →",
    },
  },

  voices: {
    metaTitle: "18 AI Voices with Emotion & Whisper",
    metaDescription:
      "Listen to 18 AI-generated SayDone voices in {count} languages. In English and Russian each preview goes from a normal tone to strong emotion, then to a quiet voice or whisper.",
    eyebrow: "18 voices · {count} languages",
    title: "Voices engineered from scratch.",
    lead: "Eight women and ten men, from a cheeky girl to a trailer bass. Every preview changes tone: normal, emotional, then quiet. The voices are coming to the desktop app; today it answers through your system voice, or an OpenAI voice with your own key.",
    note: "In English and Russian each preview goes from a normal voice to strong emotion and then to a quiet voice or whisper. In the other languages the voice says a short greeting. These are AI-generated voices of fictional people.",
    previewLanguage: "Preview language",
    previewLanguageAria: "Language of the voice previews",
    listAria: "SayDone voice previews",
    /** Names of the languages a preview can be played in: the language's own name, then its name for the reader. */
    previewLanguages: {
      en: "English",
      ru: "Русский · Russian",
      zh: "中文 · Chinese",
      es: "Español · Spanish",
      pt: "Português · Portuguese",
      fr: "Français · French",
      de: "Deutsch · German",
      ja: "日本語 · Japanese",
      ar: "العربية · Arabic",
    },
    /** Button names for screen readers; {name} is the voice, {language} is one of the names above. */
    playAria: "Play {name} sample in {language}",
    pauseAria: "Pause {name} sample in {language}",
    /** What each voice suits best, shown under its name. */
    bestFor: {
      mira: "Best for everyday tasks and good news",
      stella: "Best for rapid commands and short replies",
      kira: "Best for business calls and task lists",
      aurora: "Best for evening conversations",
      elara: "Best for focus, rest and long reading",
      selena: "Best for stories, podcasts and announcements",
      diana: "Best for deadlines and status reports",
      carina: "Best for advice and unhurried reading",
      leo: "Best for games, news and quick tips",
      max: "Best for casual chat and quick fixes",
      rigel: "Best for multi-step tasks",
      orpheus: "Best for quiet evenings and personal notes",
      sirius: "Best for briefings and long answers",
      altair: "Best for mail and daily summaries",
      draco: "Best for straight answers without padding",
      regulus: "Best for alerts and urgent steps",
      antares: "Best for archives, history and reading",
      perseus: "Best for trailers, intros and big moments",
    },
    tone: {
      eyebrow: "Character and tone control",
      title: "Switch character without switching models.",
      sub: "Every reply can be Polite, Direct, or Unfiltered. Your own voice clone is coming soon.",
      selectorAria: "Tone mode selector",
      /** {label} and {summary} come from the tone below. */
      modeLine: "{label} mode: {summary}",
      /** The example reply in quotation marks; use the marks of your language. */
      quote: "“{text}”",
      modes: {
        polite: {
          label: "Polite",
          summary: "Measured, courteous, structured confirmations.",
          example: "I filled in the contact form with your details. Ready to send — confirm whenever you'd like.",
        },
        direct: {
          label: "Direct",
          summary: "Zero fluff. Short, operational, crisp feedback.",
          example: "Form filled. Three fields. Confirm send?",
        },
        unfiltered: {
          label: "Unfiltered",
          summary: "Raw, natural, zero corporate-assistant phrasing.",
          example: "Form's filled and good to go. Give the word and it's sent.",
        },
      },
    },
    clone: {
      eyebrow: "Custom voice clone · Coming soon",
      title: "Your Own Voice",
      body: "Planned: record a short sample on your computer and SayDone will build a private voice profile stored on your disk. Not available yet.",
      status: "Coming soon",
    },
    interrupt: {
      eyebrow: "Interrupt by voice · Coming soon",
      title: "Talk Over SayDone",
      body: "Planned: start speaking while SayDone is talking and it stops to listen, using local voice activity detection. Today, replies play to the end.",
      link: "Voice setup in Docs →",
    },
  },

  download: {
    metaTitle: "Download SayDone — macOS, Windows & Linux",
    metaDescription:
      "SayDone is free and open source under the MIT License. Download the installer for Windows or Linux; macOS is coming soon.",
    eyebrow: "Download, open source under MIT",
    title: "Install on your computer.",
    leadReady: "Free and open source. Installers for Windows and Linux are ready. macOS is coming soon.",
    leadSoon:
      "Free and open source. Public installers are coming soon. Until then, the full source code is on GitHub and you can follow releases there.",
    releasesButton: "View GitHub Releases ↗",
    sourceButton: "Source code on GitHub ↗",
    howToInstall: "How to install →",
    requirementLabel: "Requirement",
    installerLabel: "Installer",
    installerFree: "Free, direct download",
    followOnGithub: "Follow on GitHub ↗",
    statusLabel: "Status",
    platforms: {
      mac: {
        body: "Desktop app for Apple Silicon and Intel Macs. Controls Chrome, opens and focuses apps, works with local files and speaks replies through the macOS system voice.",
        requirement: "macOS (minimum version confirmed at release)",
        files: ["Download for Apple Silicon", "Download for Intel"],
        firstRun:
          "First launch: open SayDone once, then go to System Settings → Privacy & Security and choose Open Anyway.",
      },
      win: {
        body: "Desktop app for 64-bit Windows. Controls Chrome, opens and focuses apps, works with local files and speaks replies through the Windows system voice.",
        requirement: "Windows 10 or 11, 64-bit",
        files: ["Download for Windows"],
        firstRun: "First launch: if Windows shows a blue warning, choose More info → Run anyway.",
      },
      linux: {
        body: "Desktop app for Linux. Our model and browser tests run here first. Replies are spoken through espeak-ng or speech-dispatcher when installed.",
        requirement: "64-bit Linux desktop",
        files: ["Download AppImage", "Download .deb"],
        firstRun: "First launch: allow the AppImage to run as a program, or install the .deb.",
      },
    },
    androidBody:
      "An Android app that sends your voice commands to SayDone on your computer is planned. It is not available yet.",
    integrity: {
      eyebrow: "Build integrity",
      title: "Checksums with every installer.",
      subReady:
        "SayDone is not signed with a paid certificate, so Windows may warn you on first launch. Each release lists SHA-256 checksums so you can verify the files before installing.",
      subSoon:
        "When installers are published, each release on GitHub will list SHA-256 checksums next to the files so you can verify them before installing. Coming soon.",
      badge: "Open source · MIT License · No analytics code in the app",
    },
  },

  docs: {
    metaTitle: "Docs & Quick Start",
    metaDescription:
      "Set up SayDone in minutes: pick a local or cloud AI model, choose a voice and tone, and control Chrome, apps and files by voice. See what works today.",
    /** The same quick start, as read by search engines and AI assistants. */
    howTo: {
      name: "How to set up SayDone",
      steps: [
        {
          name: "Get SayDone",
          text: "Download the installer for Windows or Linux from saydone.run/download. The macOS installer is coming soon.",
        },
        {
          name: "Choose a model",
          text: "Pick Ollama or LM Studio on your computer, a free cloud tier such as Google Gemini or Groq, or add your own OpenAI, Claude or xAI Grok key. Keys are encrypted with your operating system's secure storage.",
        },
        {
          name: "Pick a voice and tone",
          text: "Replies use your system voice, or an OpenAI voice with your own key. Choose Polite, Direct or Unfiltered tone.",
        },
        {
          name: "Speak or type a task",
          text: "Ask SayDone to work in Chrome, open apps or organize files. Approve or cancel on the confirmation card before anything is sent, deleted or paid.",
        },
      ],
    },
    eyebrow: "Documentation and quick start",
    title: "Up and running, step by step.",
    lead: "Choose a model, pick a voice and tone, and let SayDone work in Chrome, your apps and your files. It asks before anything is sent, deleted or paid.",
    quickStart: {
      eyebrow: "Quick start",
      title: "Four steps from setup to voice control.",
      getTitle: "Get SayDone",
      /** {link} is the link to the Download page, named by getLink. */
      getBodyReady:
        "Download the installer for Windows or Linux from {link}. The macOS installer is coming soon. On macOS, allow microphone access when asked.",
      getLink: "Download",
      /** {link} is the link to GitHub. */
      getBodySoon:
        "Public installers for macOS, Windows and Linux are coming soon. The source code is on {link}. On macOS, allow microphone access when asked.",
      modelTitle: "Choose Your Model",
      /** {ollama} and {lmStudio} are the product names in bold. */
      modelBody:
        "Pick {ollama} or {lmStudio} on your computer, a free cloud tier (Google Gemini, Groq, OpenRouter, GitHub Models), or your own OpenAI, Claude or xAI Grok key. Keys are encrypted with your operating system's secure storage. Multi-step commands were tested with the free Gemini tier; the others are supported but not yet tested end to end.",
      voiceTitle: "Pick a Voice & Tone",
      /** {say} and {whisper} are command names. */
      voiceBody:
        "Without extra setup, SayDone answers through your system voice (macOS {say}, Windows speech, or espeak-ng / speech-dispatcher on Linux). With your own OpenAI key, choose an OpenAI voice. The 18 new SayDone voices are coming to the app. Set Polite, Direct or Unfiltered tone anytime. Speech recognition is built in and works without a key or internet.",
      askTitle: "Ask, Then Approve",
      /** {shortcut} and {macShortcut} are key combinations. */
      askBody:
        "Press {shortcut} ({macShortcut} on Mac) to open SayDone and ask for a task: “Open the pricing page and read me the plans”, “Group my tabs”, “Sort my Downloads folder”. Before sending, deleting or paying, SayDone shows a confirmation card and continues from the same step after you approve.",
    },
    install: {
      eyebrow: "Installation",
      title: "Install on Windows or Linux.",
      /** {link} is the link to the Download page, named by subLink. */
      sub: "Files are on the {link}. The macOS installer is coming soon.",
      subLink: "Download page",
      windowsTitle: "Windows 10 or 11, 64-bit",
      /** {file} is a file name, {moreInfo} and {runAnyway} are the two buttons below, {shortcut} is a key combination. */
      windowsSteps: [
        "Press Download for Windows and open {file}.",
        "If a blue warning appears, choose {moreInfo}, then {runAnyway}. SayDone has no paid signature yet.",
        "Follow the installer and open SayDone from the Start menu.",
        "Press {shortcut} to call SayDone. Allow the microphone if Windows asks.",
      ],
      /** Names of the buttons in the Windows warning, as Windows shows them in your language. */
      windowsMoreInfo: "More info",
      windowsRunAnyway: "Run anyway",
      debTitle: "Ubuntu, Debian, Mint",
      /** {file} is a file type, {command} is a terminal command. */
      debSteps: [
        "Download the {file} file.",
        "Open a terminal in that folder and run {command}",
        "For control of apps and for speech, run {command}",
        "Open SayDone from the app menu. App control needs an X11 session.",
      ],
      otherTitle: "Other Linux systems",
      /** {command} is a terminal command, {package} is a package name. */
      otherSteps: [
        "Download the AppImage.",
        "In its folder run {command}",
        "Start it with {command}. If it asks for FUSE, install {package}.",
      ],
      firstTitle: "First launch, on any system",
      /** {command} is a program name. */
      firstSteps: [
        "Open Settings and choose a model: Ollama on your computer, or a cloud provider with your key.",
        "Speech recognition is built in and works without internet or a key. With your OpenAI key, SayDone uses OpenAI and falls back to the built-in one when you are offline.",
        "Turn on Dry run mode if you want to see the steps before anything really happens.",
        "Start small: “Open example.com and read it to me”.",
      ],
    },
    models: {
      eyebrow: "Model configuration",
      title: "Local models or your own provider.",
      sub: "Choose a preset in Settings, or point SayDone at any OpenAI-compatible URL.",
    },
    status: {
      eyebrow: "Feature status",
      title: "What works today and what is coming soon.",
      worksToday: "Works today",
    },
    power: {
      eyebrow: "Power workflows · Coming soon",
      title: "Show Once Macros, Screen Watcher & Parallel Tasks.",
      showOnceTitle: "Show Once → Voice Macro",
      showOnceBody:
        "Planned: show SayDone a click sequence once and replay it by voice or on a schedule. Coming soon.",
      watcherTitle: "Screen Watcher",
      watcherBody:
        "Planned: “Tell me out loud when the build finishes.” SayDone would watch only the region you choose and speak on the trigger. Coming soon.",
      messengerTitle: "Messenger Safety",
      /** {link} is the link to the Security page, named by messengerLink. */
      messengerBody:
        "Planned: messenger sending with Chat-Header Lock. Coming soon. Read how today's protections work on the {link}.",
      messengerLink: "Security page",
    },
  },

  security: {
    metaTitle: "Security & Privacy: Confirm Guard, Site Blocking",
    metaDescription:
      "How SayDone keeps you safe: it asks before sending, deleting or paying, blocks banking, payment and password pages, and uses a separate browser profile.",
    eyebrow: "Security architecture, fail-closed by default",
    title: "Power over your computer. Guarded by design.",
    lead: "A voice agent with access to your screen and apps must earn trust through verifiable engineering, not promises. SayDone is MIT open source, has no analytics code and no SayDone server, and stops for your approval before irreversible actions.",
    worksToday: "Works today",
    worksTodayChrome: "Works today in Chrome",
    confirmGuard: {
      title: "Confirm Guard",
      /** {esc} is the Esc key. */
      body: "Before SayDone sends, deletes or pays, it stops and shows the exact action on an Approve / Cancel card. Approve and it continues from the same step; Cancel and nothing is sent or changed. A double-{esc} instant stop is coming soon.",
    },
    chatLock: {
      title: "Chat-Header Lock for Messengers",
      body: "Planned: before typing into Telegram, WhatsApp, Viber, Slack or Discord, SayDone will read the active chat title and lock to that exact recipient, stopping if focus changes. Messenger sending is not available yet.",
    },
    fields: {
      title: "Password & 2FA Field Protection",
      /** {code} is a sample of page code. */
      body: "In the browser, password, PIN, card security code and 2FA fields ({code}, matching autocomplete and names) are shown to the model only as a protected placeholder, and SayDone refuses to click or type into them. API keys are encrypted with your operating system's secure storage.",
    },
    profile: {
      title: "No Analytics & Separate Browser Profile",
      body: "The app has no analytics SDK and no crash uploader, and there is no SayDone server. SayDone uses its own persistent Chrome profile, separate from your personal one, and a Clear data button in Settings erases it. With Ollama or LM Studio, the model runs on your computer.",
    },
    vision: {
      eyebrow: "Smart screen vision, scoped by design · Coming soon",
      title: "Sees only what you allow. Stops when in doubt.",
      captureTitle: "App-Scoped Capture & Fail-Closed",
      captureBody:
        "Planned design: when Smart Screen Vision ships, capture will target only the application window you explicitly permitted — never the full desktop. If window access is denied, the target window cannot be identified unambiguously, or focus moves to another app, SayDone will fail closed: it will stop, capture nothing, and tell you why.",
      blocklistTitle: "Built-In Sensitive-Site Blocklist",
      /** {state} is the name of the app's state, shown as code. */
      blocklistBody:
        "Banking, crypto wallet, payment checkout, password manager and 2FA pages are blocked in the browser today: SayDone enters the {state} state and hands control back to you. The same blocklist for native apps comes with native-app control.",
    },
    table: {
      leavesTitle: "What leaves your device",
      staysTitle: "What never leaves your device",
      /** {you} is the emphasised word below. */
      leavesIntro:
        "Only to the model endpoint {you} configure (with Ollama or LM Studio, that is your own computer):",
      leavesIntroYou: "you",
      leaves: [
        "Your request and task text",
        "The page context needed for that step, with protected fields replaced by placeholders",
      ],
      stays: [
        "API keys (encrypted locally, sent only to the provider they belong to)",
        "Password, PIN and 2FA field contents",
        "Banking, wallet and 2FA pages (blocked)",
        "Usage analytics and crash logs (there is no SayDone server)",
      ],
    },
    audit: {
      eyebrow: "Open-source auditability",
      title: "Inspect every line under the MIT License.",
      sub: "Security researchers and power users can audit the browser engine, blocklist and Confirm Guard directly on GitHub.",
      button: "Inspect Repository on GitHub ↗",
    },
  },

  faq: {
    metaTitle: "FAQ: What Works Today, Models, Voices & Privacy",
    metaDescription:
      "Direct answers about SayDone: what works today, what is coming soon, Chrome control, confirmations, supported models, voices, privacy and MIT licensing.",
    eyebrow: "Frequently asked questions",
    title: "Direct answers.",
    lead: "Everything you need to know about how SayDone operates on macOS, Windows, and Linux — and how it protects your privacy.",
    categories: {
      general: "General",
      security: "Security & Privacy",
      models: "Models & Cost",
      voices: "Voices & Platforms",
    },
    /** {soon} is the "Coming soon" label used across the site. */
    items: [
      {
        q: "What is SayDone?",
        a: "SayDone is an open-source (MIT) voice assistant for macOS, Windows and Linux, currently an open preview. Today it controls Chrome through the page structure (open, read, click, type, scroll, tabs), runs multi-step commands, opens and focuses apps, uses the clipboard and notifications, lists, searches and organizes local files, and answers out loud.",
      },
      {
        q: "What does SayDone not do yet?",
        a: "Clicking and typing inside native Mac apps, Smart Screen Vision, sending in messengers, interrupting by voice, a wake word, Show Once macros, Screen Watcher, parallel tasks, scheduled routines, voice cloning, the Android app and the macOS installer. These are marked \"{soon}\" across this site.",
      },
      {
        q: "Does SayDone take over my mouse cursor?",
        a: "In Chrome, no: SayDone works through the browser's page structure in its own browser profile, not by moving your mouse. Control of native apps through Accessibility and UI Automation is coming soon.",
      },
      {
        q: "How do I stop it?",
        a: "Press Cancel on a confirmation card, and nothing is sent or changed. A double-Esc instant stop (Coming soon) and interrupting by voice (coming soon) are planned.",
      },
      {
        q: "Does SayDone send telemetry?",
        a: "The app contains no analytics or crash-reporting code, and there is no SayDone server. Your request and the page context needed for it go to the model provider you choose. With a local Ollama or LM Studio model, the model runs on your computer.",
      },
      {
        q: "Will it send, delete or pay without asking?",
        a: "No. Before sending, deleting or paying, SayDone stops and shows a confirmation card. If you approve, it continues from the same step; if you cancel, nothing is sent or changed.",
      },
      {
        q: "Can SayDone see my passwords?",
        a: "SayDone refuses to read, click or type into password, PIN, card security code and 2FA fields, and blocks banking, crypto wallet, payment and password manager sites. API keys are encrypted with your operating system's secure storage.",
      },
      {
        q: "Is SayDone free? Which AI models are supported?",
        a: "SayDone is free and MIT open source. It supports Ollama and LM Studio on your computer, free cloud tiers (Groq, Google Gemini, OpenRouter, GitHub Models), your own OpenAI, Anthropic Claude or xAI Grok key, or any compatible custom URL. Multi-step commands were tested with the Google Gemini free tier; the other providers are supported but not yet tested end to end.",
      },
      {
        q: "What voices come with SayDone?",
        a: "Without extra setup, SayDone answers through your computer's system voice. With your own OpenAI key, it can use OpenAI voices. The 18 new SayDone voices (Mira, Stella, Kira, Aurora, Elara, Selena, Diana, Carina, Leo, Max, Rigel, Orpheus, Sirius, Altair, Draco, Regulus, Antares and Perseus) can be heard on the Voices page and are coming to the desktop app. Polite, Direct and Unfiltered tones are available. Your own voice clone (Coming soon).",
      },
      {
        q: "Is there a phone app?",
        a: "Not yet. An Android app is planned ({soon}).",
      },
    ],
  },

  changelog: {
    metaTitle: "Changelog & Roadmap",
    metaDescription:
      "Track SayDone releases: v0.1.1 with control of other programs, built-in speech recognition and documents, the first open preview, and what is coming soon.",
    eyebrow: "Changelog and releases",
    title: "Shipping in clean, verifiable stages.",
    lead: "Releases are published on GitHub Releases with SHA-256 checksums. Installers for Windows and Linux are ready; macOS is coming soon.",
    button: "GitHub Releases ↗",
    entries: [
      {
        meta: "v0.1.1 open preview, December 2026 · installers for Windows and Linux",
        title: "Other Programs, Built-in Speech Recognition & Documents",
        body: "Works inside other programs on Windows and Linux: sees the active window, clicks, types and selects text; checked with Notepad, Explorer and a form. Speech recognition is now built in and works without a key or internet. Creates, reads and converts Word, Excel, PDF and text files, merges and splits PDFs and fills PDF forms. Fills forms on websites and asks before sending, deleting or buying, also when the button is in another language. Point at something with the mouse and say what to do with it; saved skills; a warning before the same action is repeated; tasks started by a new email, off by default. Calculator for VAT, loans and dates, Excel formulas and an IBAN check. A new option for AI on your own computer: QVAC, with install guides for Ollama, LM Studio and QVAC inside Settings.",
      },
      {
        meta: "v0.1.0 open preview, December 2026 · installers for Windows and Linux",
        title: "Chrome Control, Confirm Guard & Sensitive-Site Blocking",
        body: "Desktop app for macOS, Windows and Linux: Chrome control through the page structure (open, read, click, type, scroll, tabs) in a separate persistent browser profile with a Clear data button; multi-step commands, tested end to end on Linux with the free Gemini tier; confirmation before send, delete or pay, with resume; blocking of banking, wallet, payment, password and 2FA pages and fields; opening and focusing apps, clipboard, notifications; listing, searching and organizing local files; spoken replies through the system voice, or OpenAI voices with your own OpenAI key; Polite, Direct and Unfiltered tone; support for Ollama, LM Studio, Groq, Gemini, OpenRouter, GitHub Models, OpenAI, Claude, xAI Grok and custom URLs.",
      },
      {
        meta: "Coming soon",
        title: "Native Apps, Screen Vision, Voice & Installers",
        body: "In progress: the macOS installer; clicking and typing in native Mac apps (Accessibility); Smart Screen Vision; messenger sending with Chat-Header Lock; interrupting by voice (Silero VAD); wake word; double-Esc stop; Show Once macros; Screen Watcher; parallel tasks; scheduled routines; voice clone; Android app and Drive Mode.",
      },
    ],
  },

  /** Texts shared by every use-case page. */
  useCase: {
    breadcrumbHome: "Home",
    cta: "Get SayDone Free ↗",
    docsCta: "Quick Start Docs →",
    workflowEyebrow: "Real workflow examples",
    workflowTitle: "Speak once. Executed quietly in the background.",
    specsEyebrow: "Technical specifications",
  },

  /** One entry per use-case page, keyed by the page's address. */
  useCases: {
    "mac-voice-control": {
      title: "Voice Control for macOS",
      metaTitle: "macOS Voice Control & AI Agent",
      metaDescription:
        "Control Chrome, apps and files on your Mac by voice. SayDone asks before sending, deleting or paying, and runs with local Ollama or your own model key.",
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
        },
        {
          title: "Protected Fields & Sites",
          body: "Refuses password, PIN, card security code and 2FA fields, and blocks banking, wallet, payment and password manager sites.",
        },
      ],
      workflow: [
        {
          command: "“Sort my Downloads folder.”",
          result: "Moves files into folders by type and tells you what it did.",
        },
        {
          command: "“Open the pricing page and fill in the contact form.”",
          result: "Fills the form in Chrome, then stops on a confirmation card before sending.",
        },
        {
          command: "“Watch my build and tell me out loud if it fails.”",
          result: "Planned Screen Watcher: speaks only on completion or error.",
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
      title: "Voice Control for Windows",
      metaTitle: "Windows Voice Control & AI Agent",
      metaDescription:
        "Voice control for Windows 10 and 11: SayDone drives Chrome, opens apps, organizes files, and asks before sending, deleting or paying.",
      eyebrow: "Use case for Windows",
      headline: "Voice automation for Windows 11 & 10.",
      lead: "SayDone controls Chrome through the page structure, opens and focuses apps with PowerShell, works with your files and answers through the Windows system voice. It also clicks and types inside other Windows programs through UI Automation.",
      highlights: [
        {
          title: "Chrome Without Your Mouse",
          body: "Opens pages, reads them, clicks, types, scrolls and manages tabs through the page structure, in a separate Chrome profile you can clear anytime.",
        },
        {
          title: "Native Windows Apps",
          body: "Opens and focuses apps, and clicks, types and selects text inside other programs through Microsoft UI Automation. Checked with Notepad and Explorer.",
        },
        {
          title: "Asks Before It Acts",
          body: "Before sending, deleting or paying, SayDone shows an Approve / Cancel card and continues from the same step after you approve.",
        },
      ],
      workflow: [
        {
          command: "“Group my Chrome tabs.”",
          result: "Groups your open tabs by topic in SayDone's browser profile.",
        },
        {
          command: "“Find the invoice PDF from last week.”",
          result: "Searches your local folders and reads back what it found.",
        },
        {
          command: "“Click Export in the Settings window.”",
          result: "Finds the button in the active window through UI Automation and clicks it.",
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
      title: "Android App",
      metaTitle: "SayDone for Android (Coming Soon)",
      metaDescription:
        "A SayDone Android app that sends your voice commands to SayDone on your computer, with Drive Mode, is planned. It is not available yet.",
      eyebrow: "Use case for Android",
      headline: "Your computer, from your pocket.",
      lead: "Planned: an Android app that sends your voice commands to SayDone on your computer and plays back the spoken answer, plus a hands-free Drive Mode. It is not available yet.",
      highlights: [
        {
          title: "Voice From Your Phone",
          body: "Speak a task on your phone; your computer does the work and answers out loud.",
        },
        {
          title: "Drive Mode",
          body: "A hands-free mode for the car with short spoken answers.",
        },
        {
          title: "Same Confirmations",
          body: "Anything that sends, deletes or pays will still wait for your approval.",
        },
      ],
      workflow: [
        {
          command: "“Read me the latest messages from my team.”",
          result: "Planned: your computer reads them and replies by voice on the phone.",
        },
        {
          command: "“Find a coffee place on my route.”",
          result: "Planned Drive Mode: a short spoken answer.",
        },
      ],
      specs: [
        { label: "Platform", value: "Android" },
        { label: "Status", value: "Coming soon" },
      ],
    },
    messengers: {
      title: "Safe Messengers",
      metaTitle: "Voice Messaging with Chat-Header Lock (Coming Soon)",
      metaDescription:
        "Planned: send messages in Telegram, WhatsApp, Viber, Slack and Discord by voice, locked to the verified chat and confirmed before sending. Not available yet.",
      eyebrow: "Use case for messengers",
      headline: "The right chat, every time.",
      lead: "Planned: SayDone will draft messages by voice, lock to the verified chat header before typing, and wait for your approval before sending. Messenger sending is not available yet.",
      highlights: [
        {
          title: "Chat-Header Lock",
          body: "Reads the active chat title and stops if the recipient or focus changes.",
        },
        {
          title: "Confirm Before Sending",
          body: "The same Approve / Cancel card that protects browser actions today.",
        },
        {
          title: "Works With Your Apps",
          body: "Telegram, WhatsApp, Viber, Slack and Discord desktop apps.",
        },
      ],
      workflow: [
        {
          command: "“Tell Alex in Telegram I'm running ten minutes late.”",
          result: "Planned: drafts the message in Alex's chat and asks you to confirm.",
        },
        {
          command: "“Confirm.”",
          result: "Planned: sends only after the chat header is verified again.",
        },
      ],
      specs: [
        { label: "Status", value: "Coming soon" },
        { label: "Confirm", value: "Before every send" },
      ],
    },
    "local-ollama-voice-ai": {
      title: "Local Ollama Voice AI",
      metaTitle: "Local Voice AI with Ollama & LM Studio",
      metaDescription:
        "Run SayDone with a model on your own computer through Ollama or LM Studio, with no API key. Free, open source and MIT licensed.",
      eyebrow: "Use case for local models",
      headline: "Your model, on your own computer.",
      lead: "SayDone supports Ollama, LM Studio and QVAC as model providers, so the model runs on your computer with no API key. Speech recognition is built into the app and works without a key or internet.",
      highlights: [
        {
          title: "Ollama, LM Studio & QVAC",
          body: "Built-in presets for Ollama (http://127.0.0.1:11434), LM Studio (http://127.0.0.1:1234/v1) and QVAC (http://127.0.0.1:11435/v1), plus any OpenAI-compatible custom URL. Settings show how to install each one.",
        },
        {
          title: "System Voice Replies",
          body: "Replies are spoken through your computer's system voice, with no cloud speech service needed.",
        },
        {
          title: "Bundled Offline Speech Recognition",
          body: "Speech recognition built into the app, with no key and no internet.",
        },
      ],
      workflow: [
        {
          command: "Install Ollama and pull a model such as qwen2.5:7b.",
          result: "Select Ollama in SayDone Settings.",
        },
        {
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
  },
};

/** The shape of a dictionary: the same keys as English, with any text. */
export type Dict = typeof en;

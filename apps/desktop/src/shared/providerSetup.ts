import type { ProviderId } from "./types";

/** What a person installs to run an AI on their own computer, and what they get for it. */
export interface ProviderSetup {
  /** One sentence: what it is and who makes it. */
  about: string;
  /** What the person gets. */
  gives: string[];
  /** What the computer needs before the first step. */
  needs: string;
  /** The steps in order. `copy` is the exact text the person pastes somewhere else. */
  steps: { text: string; copy?: string }[];
  /** A limit the person should know before starting. */
  note?: string;
  /** Where the program comes from. */
  site: string;
}

/** The settings SayDone needs from QVAC: a long enough conversation, and tool calls switched on. */
export const QVAC_CONFIG = `{
  "serve": {
    "models": {
      "saydone": {
        "model": "QWEN3_4B_INST_Q4_K_M",
        "default": true,
        "preload": true,
        "config": { "ctxSize": 16384, "tools": true }
      }
    }
  }
}`;

export const PROVIDER_SETUP: Partial<Record<ProviderId, ProviderSetup>> = {
  ollama: {
    about: "Ollama is a free program that runs open AI models on your own computer.",
    gives: [
      "An AI that works without internet once its model is downloaded",
      "What you say and the files you open stay on this computer",
      "No account and no key",
    ],
    needs: "About 8 GB of memory for the suggested model. The model is a download of several GB.",
    steps: [
      { text: "Install Ollama from its site", copy: "https://ollama.com/download" },
      { text: "Download a model: paste this into a terminal", copy: "ollama pull qwen2.5:7b" },
      { text: "Choose Ollama above. It answers at the address in “Local endpoint”." },
    ],
    site: "ollama.com",
  },
  lmstudio: {
    about: "LM Studio is a free desktop app that downloads and runs open AI models on your own computer.",
    gives: [
      "An AI that works without internet once its model is downloaded",
      "What you say and the files you open stay on this computer",
      "Models are chosen and downloaded in a window, without a terminal",
    ],
    needs: "About 8 GB of memory for a mid-size model. Each model is a download of several GB.",
    steps: [
      { text: "Install LM Studio from its site", copy: "https://lmstudio.ai" },
      { text: "In LM Studio, download a model and load it" },
      { text: "In LM Studio, start the local server" },
      { text: "Choose LM Studio above and put the model's name in “Model”." },
    ],
    site: "lmstudio.ai",
  },
  qvac: {
    about: "QVAC is Tether's open-source kit (Apache 2.0) for running AI on your own device.",
    gives: [
      "An AI that works without internet once its model is downloaded",
      "What you say and the files you open stay on this computer",
      "No account and no key",
    ],
    needs:
      "Node.js 22.21 or newer and a terminal. Windows 10 or newer, Linux, or a Mac with Apple silicon. About 8 GB of memory for the suggested model.",
    steps: [
      { text: "Install QVAC's command-line tool: paste this into a terminal", copy: "npm install -g @qvac/cli" },
      { text: "In an empty folder, save this text as qvac.config.json", copy: QVAC_CONFIG },
      { text: "Start QVAC in that folder. The first start downloads the model", copy: "qvac sdk serve --openai" },
      { text: "Choose QVAC above. The model's name is “saydone”." },
    ],
    note: "QVAC is young and changes often. If a step fails, its own guide has the current commands.",
    site: "qvac.tether.io",
  },
};

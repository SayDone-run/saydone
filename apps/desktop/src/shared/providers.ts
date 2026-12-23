import type { ProviderGroup, ProviderId } from "./types";

export interface ProviderPreset {
  id: ProviderId;
  group: ProviderGroup;
  label: string;
  baseUrl: string;
  defaultModel: string;
  quickModels: string[];
  badge: "$0 · Offline" | "$0 · Free Tier" | "BYOK";
  requiresKey: boolean;
  isLocal?: boolean;
}

export const PROVIDER_GROUPS: { id: ProviderGroup; label: string }[] = [
  { id: "free-local", label: "Free · Local" },
  { id: "free-cloud", label: "Free · Cloud" },
  { id: "flagship-custom", label: "Flagship / Custom" },
];

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "ollama",
    group: "free-local",
    label: "Ollama",
    baseUrl: "http://127.0.0.1:11434",
    defaultModel: "qwen2.5:7b",
    quickModels: ["qwen2.5:7b", "llama3.2:3b", "qwen2.5vl:7b"],
    badge: "$0 · Offline",
    requiresKey: false,
    isLocal: true,
  },
  {
    id: "lmstudio",
    group: "free-local",
    label: "LM Studio",
    baseUrl: "http://127.0.0.1:1234/v1",
    defaultModel: "local-model",
    quickModels: ["local-model", "qwen2.5-7b-instruct", "llama-3.2-3b-instruct"],
    badge: "$0 · Offline",
    requiresKey: false,
    isLocal: true,
  },
  {
    id: "qvac",
    group: "free-local",
    label: "QVAC",
    baseUrl: "http://127.0.0.1:11435/v1",
    defaultModel: "saydone",
    quickModels: ["saydone"],
    badge: "$0 · Offline",
    requiresKey: false,
    isLocal: true,
  },
  {
    id: "groq",
    group: "free-cloud",
    label: "Groq Free",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    quickModels: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    badge: "$0 · Free Tier",
    requiresKey: true,
  },
  {
    id: "gemini",
    group: "free-cloud",
    label: "Gemini Free",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-3.1-flash-lite",
    quickModels: ["gemini-3.1-flash-lite", "gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.8-flash"],
    badge: "$0 · Free Tier",
    requiresKey: true,
  },
  {
    id: "openrouter",
    group: "free-cloud",
    label: "OpenRouter :free",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    quickModels: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "deepseek/deepseek-r1:free",
      "qwen/qwen-2.5-72b-instruct:free",
    ],
    badge: "$0 · Free Tier",
    requiresKey: true,
  },
  {
    id: "github-models",
    group: "free-cloud",
    label: "GitHub Models",
    baseUrl: "https://models.inference.ai.azure.com",
    defaultModel: "gpt-4o-mini",
    quickModels: ["gpt-4o-mini", "Meta-Llama-3.1-70B-Instruct"],
    badge: "$0 · Free Tier",
    requiresKey: true,
  },
  {
    id: "openai",
    group: "flagship-custom",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-6.2-sol",
    quickModels: ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-6-luna", "gpt-4o"],
    badge: "BYOK",
    requiresKey: true,
  },
  {
    id: "anthropic",
    group: "flagship-custom",
    label: "Claude",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-5-6",
    quickModels: ["claude-sonnet-5-6", "claude-opus-5-6", "claude-haiku-5-5"],
    badge: "BYOK",
    requiresKey: true,
  },
  {
    id: "xai",
    group: "flagship-custom",
    label: "xAI Grok",
    baseUrl: "https://api.grok.com/v1",
    defaultModel: "grok-4.7",
    quickModels: ["grok-4.7", "grok-4.3"],
    badge: "BYOK",
    requiresKey: true,
  },
  {
    id: "mistral",
    group: "flagship-custom",
    label: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    quickModels: ["mistral-small-latest", "mistral-large-latest"],
    badge: "BYOK",
    requiresKey: true,
  },
  {
    id: "custom",
    group: "flagship-custom",
    label: "Custom URL",
    baseUrl: "http://127.0.0.1:8080/v1",
    defaultModel: "local-model",
    quickModels: [],
    badge: "BYOK",
    requiresKey: false,
  },
];

export function getProviderPreset(id: ProviderId): ProviderPreset {
  return PROVIDER_PRESETS.find((p) => p.id === id) ?? PROVIDER_PRESETS[0];
}

/** Model providers shown in the picker on the home page. Their texts are in the dictionary (`home.models`). */
export type TierTab = "free-local" | "free-cloud" | "flagship-custom";
export type ModelId =
  | "ollama"
  | "lmstudio"
  | "qvac"
  | "gemini"
  | "groq"
  | "openrouter"
  | "github-models"
  | "openai"
  | "anthropic"
  | "xai"
  | "custom";
export type ModelCost = "freeLocal" | "freeTier" | "ownKey" | "ownKeyOptional";
export type ModelCapability = "toolCalling" | "local" | "cloud";

export interface ModelOption {
  id: ModelId;
  tab: TierTab;
  /** A product name, the same in every language. Without it the name comes from the dictionary. */
  name?: string;
  cost: ModelCost;
  defaultModel: string;
  altModels?: string;
  endpoint: string;
  capabilities: ModelCapability[];
  requiresKey: boolean;
}

export const MODEL_TABS: TierTab[] = ["free-local", "free-cloud", "flagship-custom"];

export const MODELS: ModelOption[] = [
  {
    id: "ollama",
    tab: "free-local",
    name: "Ollama",
    cost: "freeLocal",
    defaultModel: "qwen2.5:7b",
    altModels: "llama3.2:3b · qwen2.5vl:7b",
    endpoint: "http://127.0.0.1:11434",
    capabilities: ["toolCalling", "local"],
    requiresKey: false,
  },
  {
    id: "lmstudio",
    tab: "free-local",
    name: "LM Studio",
    cost: "freeLocal",
    defaultModel: "local-model",
    altModels: "qwen2.5-7b-instruct · llama-3.2-3b-instruct",
    endpoint: "http://127.0.0.1:1234/v1",
    capabilities: ["toolCalling", "local"],
    requiresKey: false,
  },
  {
    id: "qvac",
    tab: "free-local",
    name: "QVAC",
    cost: "freeLocal",
    defaultModel: "saydone",
    endpoint: "http://127.0.0.1:11435/v1",
    capabilities: ["toolCalling", "local"],
    requiresKey: false,
  },
  {
    id: "gemini",
    tab: "free-cloud",
    name: "Google Gemini 3.1 Flash Lite",
    cost: "freeTier",
    defaultModel: "gemini-3.1-flash-lite",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "groq",
    tab: "free-cloud",
    name: "Groq",
    cost: "freeTier",
    defaultModel: "llama-3.3-70b-versatile",
    altModels: "llama-3.1-8b-instant",
    endpoint: "https://api.groq.com/openai/v1",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "openrouter",
    tab: "free-cloud",
    name: "OpenRouter :free",
    cost: "freeTier",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    altModels: "deepseek/deepseek-r1:free · qwen/qwen-2.5-72b-instruct:free",
    endpoint: "https://openrouter.ai/api/v1",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "github-models",
    tab: "free-cloud",
    name: "GitHub Models",
    cost: "freeTier",
    defaultModel: "gpt-4o-mini",
    altModels: "Meta-Llama-3.1-70B-Instruct",
    endpoint: "https://models.inference.ai.azure.com",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "openai",
    tab: "flagship-custom",
    name: "OpenAI",
    cost: "ownKey",
    defaultModel: "gpt-4o",
    altModels: "o3-mini",
    endpoint: "https://api.openai.com/v1",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "anthropic",
    tab: "flagship-custom",
    name: "Anthropic Claude",
    cost: "ownKey",
    defaultModel: "claude-sonnet-4-5",
    endpoint: "https://api.anthropic.com/v1",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "xai",
    tab: "flagship-custom",
    name: "xAI Grok",
    cost: "ownKey",
    defaultModel: "grok-4.7",
    altModels: "grok-4.3",
    endpoint: "https://api.grok.com/v1",
    capabilities: ["toolCalling", "cloud"],
    requiresKey: true,
  },
  {
    id: "custom",
    tab: "flagship-custom",
    cost: "ownKeyOptional",
    defaultModel: "local-model",
    endpoint: "http://127.0.0.1:8080/v1",
    capabilities: ["toolCalling", "local"],
    requiresKey: false,
  },
];

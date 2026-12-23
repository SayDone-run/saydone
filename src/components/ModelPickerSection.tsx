"use client";

import { useState } from "react";

type TierTab = "free-local" | "free-cloud" | "flagship-custom";

interface ModelOption {
  id: string;
  tab: TierTab;
  name: string;
  tagline: string;
  cost: string;
  defaultModel: string;
  altModels?: string;
  endpoint: string;
  capabilities: string[];
  requiresKey: boolean;
}

const TABS: { id: TierTab; label: string }[] = [
  { id: "free-local", label: "Free · Local" },
  { id: "free-cloud", label: "Free · Cloud" },
  { id: "flagship-custom", label: "Flagship & Custom" },
];

const MODELS: ModelOption[] = [
  {
    id: "ollama",
    tab: "free-local",
    name: "Ollama",
    tagline: "Runs the model on your own computer. No API key needed.",
    cost: "Free · Local",
    defaultModel: "qwen2.5:7b",
    altModels: "llama3.2:3b · qwen2.5vl:7b",
    endpoint: "http://127.0.0.1:11434",
    capabilities: ["Tool Calling", "Local"],
    requiresKey: false,
  },
  {
    id: "lmstudio",
    tab: "free-local",
    name: "LM Studio",
    tagline: "OpenAI-compatible local server for GGUF & MLX models — no API key required.",
    cost: "Free · Local",
    defaultModel: "local-model",
    altModels: "qwen2.5-7b-instruct · llama-3.2-3b-instruct",
    endpoint: "http://127.0.0.1:1234/v1",
    capabilities: ["Tool Calling", "Local"],
    requiresKey: false,
  },
  {
    id: "gemini",
    tab: "free-cloud",
    name: "Google Gemini 3.1 Flash Lite",
    tagline: "Free API tier with tool calling. Multi-step Chrome commands were tested end to end with this model.",
    cost: "Free API tier",
    defaultModel: "gemini-3.1-flash-lite",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "groq",
    tab: "free-cloud",
    name: "Groq",
    tagline: "Ultra-low-latency Llama 3.3 70B inference that pairs cleanly with free Whisper STT.",
    cost: "Free API tier",
    defaultModel: "llama-3.3-70b-versatile",
    altModels: "llama-3.1-8b-instant",
    endpoint: "https://api.groq.com/openai/v1",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "openrouter",
    tab: "free-cloud",
    name: "OpenRouter :free",
    tagline: "One endpoint for free open-weights models such as Llama 3.3 and Qwen.",
    cost: "Free API tier",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    altModels: "deepseek/deepseek-r1:free · qwen/qwen-2.5-72b-instruct:free",
    endpoint: "https://openrouter.ai/api/v1",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "github-models",
    tab: "free-cloud",
    name: "GitHub Models",
    tagline: "Free developer tier via your GitHub token with OpenAI-compatible chat completions.",
    cost: "Free API tier",
    defaultModel: "gpt-4o-mini",
    altModels: "Meta-Llama-3.1-70B-Instruct",
    endpoint: "https://models.inference.ai.azure.com",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "openai",
    tab: "flagship-custom",
    name: "OpenAI",
    tagline: "Your own OpenAI key for GPT-4o and o3-mini with function calling.",
    cost: "Your API key",
    defaultModel: "gpt-4o",
    altModels: "o3-mini",
    endpoint: "https://api.openai.com/v1",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "anthropic",
    tab: "flagship-custom",
    name: "Anthropic Claude",
    tagline: "Your own Anthropic key for Claude Sonnet 4.5.",
    cost: "Your API key",
    defaultModel: "claude-sonnet-4-5",
    endpoint: "https://api.anthropic.com/v1",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "xai",
    tab: "flagship-custom",
    name: "xAI Grok",
    tagline: "Your own xAI key for Grok 4.7 with tool calling.",
    cost: "Your API key",
    defaultModel: "grok-4.7",
    altModels: "grok-4.3",
    endpoint: "https://api.grok.com/v1",
    capabilities: ["Tool Calling", "Cloud"],
    requiresKey: true,
  },
  {
    id: "custom",
    tab: "flagship-custom",
    name: "Custom OpenAI URL",
    tagline: "Point SayDone at any OpenAI-compatible local proxy, self-hosted vLLM, or private gateway.",
    cost: "Your API key (optional)",
    defaultModel: "local-model",
    endpoint: "http://127.0.0.1:8080/v1",
    capabilities: ["Tool Calling", "Local"],
    requiresKey: false,
  },
];

export function ModelPickerSection() {
  const [activeTab, setActiveTab] = useState<TierTab>("free-local");
  const [selectedId, setSelectedId] = useState<string>("ollama");
  const [copied, setCopied] = useState(false);

  const visibleModels = MODELS.filter((m) => m.tab === activeTab);
  const selected = MODELS.find((m) => m.id === selectedId) ?? visibleModels[0];

  const handleTabChange = (tab: TierTab) => {
    setActiveTab(tab);
    const first = MODELS.find((m) => m.tab === tab);
    if (first) setSelectedId(first.id);
    setCopied(false);
  };

  const configJson = JSON.stringify(
    {
      provider: selected.id,
      model: selected.defaultModel,
      baseUrl: selected.endpoint,
      apiKeyRequired: selected.requiresKey,
    },
    null,
    2,
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(configJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="section model-picker" aria-labelledby="model-picker-title">
      <div className="wrap">
        <span className="eyebrow">Choose your model</span>
        <h2 id="model-picker-title" className="section-h2">
          Run free and local, free cloud, or your own key.
        </h2>
        <p className="section-sub">
          There is no SayDone server in the middle of your prompts. Pick a provider in Settings and
          switch anytime. All of these are supported; end-to-end tests so far used the free Gemini tier.
        </p>

        <div className="mp-tabs" role="tablist" aria-label="Model pricing tier">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`mp-tab${activeTab === t.id ? " is-active" : ""}`}
              onClick={() => handleTabChange(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mp-grid">
          {visibleModels.map((m) => {
            const isSelected = selected.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className={`mp-card${isSelected ? " is-selected" : ""}`}
                onClick={() => {
                  setSelectedId(m.id);
                  setCopied(false);
                }}
              >
                <div className="mp-card-top">
                  <span className="mp-card-name">{m.name}</span>
                  <span className="mp-cost-tag">{m.cost}</span>
                </div>
                <p className="mp-card-desc">{m.tagline}</p>
                <div className="mp-card-foot">
                  <span>{m.defaultModel}</span>
                  <span className="mp-card-cta">{isSelected ? "Selected" : "Inspect →"}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mp-preview" aria-live="polite">
          <div className="mp-preview-head">
            <div>
              <div className="mp-preview-kicker">Quick Setup Preview</div>
              <h3 className="mp-preview-title">{selected.name}</h3>
            </div>
            <button type="button" className="mp-copy-btn" onClick={handleCopy}>
              {copied ? "Copied ✓" : "Copy config"}
            </button>
          </div>

          <div className="mp-meta-grid">
            <div className="mp-meta-cell">
              <span className="mp-meta-label">Cost</span>
              <span className="mp-meta-val">{selected.cost}</span>
            </div>
            <div className="mp-meta-cell">
              <span className="mp-meta-label">Capabilities</span>
              <div className="mp-cap-row">
                {selected.capabilities.map((c) => (
                  <span key={c} className="mp-cap">
                    {c}
                  </span>
                ))}
              </div>
            </div>
            <div className="mp-meta-cell">
              <span className="mp-meta-label">Default Model</span>
              <span className="mp-meta-val mp-break">{selected.defaultModel}</span>
              {selected.altModels && <span className="mp-meta-sub">{selected.altModels}</span>}
            </div>
            <div className="mp-meta-cell">
              <span className="mp-meta-label">Endpoint URL</span>
              <span className="mp-meta-val mp-break">{selected.endpoint}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

import type { ProviderConfig, ProviderId, ToneMode } from "../../shared/types";
import { TONE_MODES } from "../../shared/voices";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmStreamChunk {
  deltaText?: string;
  toolCall?: {
    id: string;
    name: string;
    arguments: Record<string, unknown>;
  };
  done?: boolean;
}

export interface LlmRequestOptions {
  config: ProviderConfig;
  apiKey?: string;
  toneMode: ToneMode;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface PreparedHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

const DEFAULT_ENDPOINTS: Record<ProviderId, string> = {
  ollama: "http://127.0.0.1:11434/api/chat",
  xai: "https://api.x.ai/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

export function buildSystemPrompt(toneMode: ToneMode): string {
  const mode = TONE_MODES.find((t) => t.id === toneMode) ?? TONE_MODES[0];
  return [
    "You are SayDone, a native voice OS assistant for macOS and Windows.",
    "Prefer Tier 1 native OS APIs and Tier 2 filesystem/browser tools before falling back to Tier 3 Smart Screen Vision.",
    "Never execute external sends, file deletions, payments, or destructive shell commands without invoking the Confirm safety gate.",
    `Tone mode (${mode.label}): ${mode.systemPrompt}`,
  ].join("\n");
}

/**
 * Builds the provider-specific HTTP request for Ollama (local offline),
 * xAI Grok, OpenAI, OpenRouter, or Anthropic Claude.
 */
export function buildProviderRequest(options: LlmRequestOptions): PreparedHttpRequest {
  const { config, apiKey, toneMode, messages, tools } = options;
  const systemPrompt = buildSystemPrompt(toneMode);
  const url = config.baseUrl?.trim() || DEFAULT_ENDPOINTS[config.provider];

  if (config.provider === "ollama") {
    return {
      url,
      headers: { "Content-Type": "application/json" },
      body: {
        model: config.model || "llama3.2",
        stream: true,
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        ...(tools && tools.length > 0
          ? {
              tools: tools.map((t) => ({
                type: "function",
                function: {
                  name: t.name,
                  description: t.description,
                  parameters: t.parameters,
                },
              })),
            }
          : {}),
      },
    };
  }

  if (config.provider === "anthropic") {
    if (!apiKey) {
      throw new Error("Anthropic API key is required (stored locally via safeStorage).");
    }
    return {
      url,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: {
        model: config.model || "claude-sonnet-4-20250514",
        max_tokens: 1024,
        stream: true,
        system: systemPrompt,
        messages: messages.filter((m) => m.role !== "system"),
        ...(tools && tools.length > 0
          ? {
              tools: tools.map((t) => ({
                name: t.name,
                description: t.description,
                input_schema: t.parameters,
              })),
            }
          : {}),
      },
    };
  }

  // OpenAI-compatible: xAI Grok, OpenAI, OpenRouter
  if (!apiKey) {
    throw new Error(`${config.provider.toUpperCase()} API key is required (BYOK).`);
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://saydone.run";
    headers["X-Title"] = "SayDone Desktop";
  }

  return {
    url,
    headers,
    body: {
      model: config.model,
      stream: true,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
      ...(tools && tools.length > 0
        ? {
            tools: tools.map((t) => ({
              type: "function",
              function: {
                name: t.name,
                description: t.description,
                parameters: t.parameters,
              },
            })),
          }
        : {}),
    },
  };
}

/**
 * Streams response chunks from the configured LLM provider with AbortSignal support
 * so <150ms voice barge-in cancels in-flight inference immediately.
 */
export async function* streamCompletion(
  options: LlmRequestOptions,
): AsyncGenerator<LlmStreamChunk> {
  const prepared = buildProviderRequest(options);
  const fetchFn = options.fetchImpl ?? fetch;

  const response = await fetchFn(prepared.url, {
    method: "POST",
    headers: prepared.headers,
    body: JSON.stringify(prepared.body),
    signal: options.signal,
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(`Provider ${options.config.provider} HTTP ${response.status}: ${errBody.slice(0, 200)}`);
  }

  if (!response.body) {
    yield { done: true };
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (options.config.provider === "ollama") {
        const parsed = JSON.parse(line) as {
          message?: { content?: string };
          done?: boolean;
        };
        if (parsed.message?.content) {
          yield { deltaText: parsed.message.content };
        }
        if (parsed.done) {
          yield { done: true };
          return;
        }
        continue;
      }

      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") {
        yield { done: true };
        return;
      }

      const parsed = JSON.parse(data) as Record<string, unknown>;
      if (options.config.provider === "anthropic") {
        const delta = parsed.delta as { text?: string } | undefined;
        if (delta?.text) yield { deltaText: delta.text };
      } else {
        const choices = parsed.choices as
          | Array<{ delta?: { content?: string } }>
          | undefined;
        const deltaText = choices?.[0]?.delta?.content;
        if (deltaText) yield { deltaText };
      }
    }
  }

  yield { done: true };
}

import type { ProviderConfig, ProviderId, ToneMode } from "../../shared/types";
import { TONE_MODES } from "../../shared/voices";
import type { ExecutionResult, NativeOsEngine } from "../os/engine";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ParsedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface LlmStreamChunk {
  deltaText?: string;
  toolCall?: ParsedToolCall;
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

export const DEFAULT_OS_TOOLS: ToolDefinition[] = [
  {
    name: "app_focus",
    description: "Focus or launch a native desktop application by name.",
    parameters: {
      type: "object",
      properties: { app: { type: "string" } },
      required: ["app"],
    },
  },
  {
    name: "url_open",
    description: "Open an http/https URL in the default desktop browser.",
    parameters: {
      type: "object",
      properties: { url: { type: "string" } },
      required: ["url"],
    },
  },
  {
    name: "fs_list",
    description: "List files and folders inside a safe directory.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
  },
  {
    name: "fs_search",
    description: "Search for files by name inside a directory.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" }, query: { type: "string" } },
      required: ["path", "query"],
    },
  },
  {
    name: "fs_organize",
    description: "Organize loose files in a folder into Documents/Images/Archives/Code subfolders.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" }, dryRun: { type: "boolean" } },
      required: ["path"],
    },
  },
  {
    name: "telegram_send",
    description: "Propose sending a Telegram message (always gated by Confirm).",
    parameters: {
      type: "object",
      properties: { recipient: { type: "string" }, message: { type: "string" } },
      required: ["recipient", "message"],
    },
  },
  {
    name: "fs_delete",
    description: "Propose deleting a file (always gated by Confirm).",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
  },
  {
    name: "browser_navigate",
    description: "Open or navigate the active Chromium browser tab (Chrome, Brave, Edge, Arc, Opera, Vivaldi, Chromium) via CDP and wait for load.",
    parameters: {
      type: "object",
      properties: { url: { type: "string" } },
      required: ["url"],
    },
  },
  {
    name: "browser_snapshot",
    description: "Extract visible interactive elements on the current page with numbered IDs, labels, and screen-space bounding boxes.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "browser_click",
    description: "Click a page element by snapshot numeric ID or CSS selector, gliding the Orbit Target Follower to it first.",
    parameters: {
      type: "object",
      properties: { target: { type: "string", description: "Snapshot element ID or CSS selector" } },
      required: ["target"],
    },
  },
  {
    name: "browser_type",
    description: "Focus an input/textarea by snapshot ID or CSS selector, type text smoothly, and optionally press Enter.",
    parameters: {
      type: "object",
      properties: {
        target: { type: "string", description: "Snapshot element ID or CSS selector" },
        text: { type: "string" },
        pressEnter: { type: "boolean" },
      },
      required: ["target", "text"],
    },
  },
  {
    name: "browser_scroll",
    description: "Scroll the active browser page smoothly in a direction.",
    parameters: {
      type: "object",
      properties: {
        direction: { type: "string", enum: ["down", "up", "left", "right", "top", "bottom"] },
        amount: { type: "number" },
      },
      required: ["direction"],
    },
  },
  {
    name: "browser_read_page",
    description: "Read a concise text summary (title, URL, headings, body text) of the active browser page.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "screen_vision_inspect",
    description: "Capture the desktop screen and analyze UI elements when no native OS API exists.",
    parameters: {
      type: "object",
      properties: { prompt: { type: "string" } },
      required: ["prompt"],
    },
  },
];

const DEFAULT_ENDPOINTS: Record<ProviderId, string> = {
  ollama: "http://127.0.0.1:11434/api/chat",
  lmstudio: "http://127.0.0.1:1234/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  "github-models": "https://models.inference.ai.azure.com/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
  xai: "https://api.x.ai/v1/chat/completions",
  custom: "http://127.0.0.1:8080/v1/chat/completions",
};

function resolveEndpoint(provider: ProviderId, baseUrl?: string): string {
  const raw = baseUrl?.trim();
  if (!raw) return DEFAULT_ENDPOINTS[provider];
  const clean = raw.replace(/\/+$/, "");
  if (provider === "ollama") {
    return clean.endsWith("/api/chat") ? clean : `${clean}/api/chat`;
  }
  if (provider === "anthropic") {
    return clean.endsWith("/messages") ? clean : `${clean}/messages`;
  }
  return clean.endsWith("/chat/completions") ? clean : `${clean}/chat/completions`;
}

function isLocalUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname.endsWith(".local")
    );
  } catch {
    return false;
  }
}

export function buildSystemPrompt(toneMode: ToneMode): string {
  const mode = TONE_MODES.find((t) => t.id === toneMode) ?? TONE_MODES[0];
  return [
    "You are SayDone, a native voice OS assistant for macOS, Windows, and Linux.",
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
  const url = resolveEndpoint(config.provider, config.baseUrl);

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

  const keyOptional =
    config.provider === "lmstudio" ||
    (config.provider === "custom" && (isLocalUrl(url) || !apiKey));
  if (!apiKey && !keyOptional) {
    throw new Error(`${config.provider.toUpperCase()} API key is required (BYOK).`);
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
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

function safeParseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Streams response text and tool calls from the configured LLM provider with
 * AbortSignal support so <150ms voice barge-in cancels in-flight inference immediately.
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

  // Accumulate OpenAI-compatible incremental tool call chunks by index
  const pendingOpenAiTools = new Map<number, { id: string; name: string; argsRaw: string }>();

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
          message?: {
            content?: string;
            tool_calls?: Array<{ function?: { name?: string; arguments?: unknown } }>;
          };
          done?: boolean;
        };
        if (parsed.message?.content) {
          yield { deltaText: parsed.message.content };
        }
        if (parsed.message?.tool_calls) {
          for (let idx = 0; idx < parsed.message.tool_calls.length; idx++) {
            const fn = parsed.message.tool_calls[idx]?.function;
            if (fn?.name) {
              yield {
                toolCall: {
                  id: `ollama_tc_${Date.now()}_${idx}`,
                  name: fn.name,
                  arguments: safeParseArgs(fn.arguments),
                },
              };
            }
          }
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
        for (const tc of pendingOpenAiTools.values()) {
          if (tc.name) {
            yield {
              toolCall: {
                id: tc.id || `tc_${Date.now()}`,
                name: tc.name,
                arguments: safeParseArgs(tc.argsRaw),
              },
            };
          }
        }
        yield { done: true };
        return;
      }

      const parsed = JSON.parse(data) as Record<string, unknown>;
      if (options.config.provider === "anthropic") {
        const delta = parsed.delta as { text?: string } | undefined;
        if (delta?.text) yield { deltaText: delta.text };
        const block = parsed.content_block as
          | { type?: string; id?: string; name?: string; input?: unknown }
          | undefined;
        if (block?.type === "tool_use" && block.name) {
          yield {
            toolCall: {
              id: block.id ?? `ant_tc_${Date.now()}`,
              name: block.name,
              arguments: safeParseArgs(block.input),
            },
          };
        }
      } else {
        const choices = parsed.choices as
          | Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>
          | undefined;
        const delta = choices?.[0]?.delta;
        if (delta?.content) yield { deltaText: delta.content };
        if (delta?.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const prev = pendingOpenAiTools.get(idx) ?? { id: "", name: "", argsRaw: "" };
            pendingOpenAiTools.set(idx, {
              id: tc.id ?? prev.id,
              name: tc.function?.name ?? prev.name,
              argsRaw: prev.argsRaw + (tc.function?.arguments ?? ""),
            });
          }
        }
      }
    }
  }

  for (const tc of pendingOpenAiTools.values()) {
    if (tc.name) {
      yield {
        toolCall: {
          id: tc.id || `tc_${Date.now()}`,
          name: tc.name,
          arguments: safeParseArgs(tc.argsRaw),
        },
      };
    }
  }
  yield { done: true };
}

export interface AgentTurnResult {
  replyText: string;
  toolResults: ExecutionResult[];
  pendingConfirm?: ExecutionResult;
}

/**
 * Runs a real streaming LLM turn with NativeOsEngine tool execution.
 * Safe Tier 1/2/3 tools execute immediately and feed back; Tier 4 Confirm actions
 * pause cleanly and return pendingConfirm for the HUD Confirm card.
 */
export async function runAgentTurn(options: {
  llm: Omit<LlmRequestOptions, "tools">;
  engine: NativeOsEngine;
  tools?: ToolDefinition[];
  onTextDelta?: (chunk: string) => void;
}): Promise<AgentTurnResult> {
  let replyText = "";
  const toolCalls: ParsedToolCall[] = [];

  for await (const chunk of streamCompletion({
    ...options.llm,
    tools: options.tools ?? DEFAULT_OS_TOOLS,
  })) {
    if (chunk.deltaText) {
      replyText += chunk.deltaText;
      options.onTextDelta?.(chunk.deltaText);
    }
    if (chunk.toolCall) {
      toolCalls.push(chunk.toolCall);
    }
  }

  const toolResults: ExecutionResult[] = [];
  for (const tc of toolCalls) {
    const res = await options.engine.dispatch({
      id: tc.id,
      tool: tc.name,
      title: `Run ${tc.name}`,
      target: String(tc.arguments.recipient ?? tc.arguments.app ?? tc.arguments.path ?? "Desktop OS"),
      summary: replyText || `Execute ${tc.name}`,
      payload: tc.arguments,
    });
    toolResults.push(res);
    if (res.status === "needs_confirm") {
      return { replyText, toolResults, pendingConfirm: res };
    }
  }

  return { replyText, toolResults };
}

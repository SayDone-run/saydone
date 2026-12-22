import { describe, expect, it } from "vitest";
import {
  buildProviderRequest,
  buildSystemPrompt,
  runAgentTurn,
  streamCompletion,
} from "../src/main/llm/provider";
import { NativeOsEngine } from "../src/main/os/engine";

describe("Unified LLM Provider (Ollama + BYOK) & Tool Loop", () => {
  it("builds local Ollama request without requiring an API key", () => {
    const req = buildProviderRequest({
      config: {
        provider: "ollama",
        model: "llama3.2",
        hasStoredKey: false,
      },
      toneMode: "direct",
      messages: [{ role: "user", content: "Group my browser tabs" }],
    });
    expect(req.url).toBe("http://127.0.0.1:11434/api/chat");
    expect(req.headers.Authorization).toBeUndefined();
    expect(req.body.model).toBe("llama3.2");
    expect(req.body.stream).toBe(true);
  });

  it("builds xAI Grok BYOK request with Bearer token and tone prompt", () => {
    const req = buildProviderRequest({
      config: {
        provider: "xai",
        model: "grok-3-mini",
        hasStoredKey: true,
      },
      apiKey: "xai-test-key",
      toneMode: "unfiltered",
      messages: [{ role: "user", content: "Summarize inbox" }],
    });
    expect(req.url).toBe("https://api.x.ai/v1/chat/completions");
    expect(req.headers.Authorization).toBe("Bearer xai-test-key");
    const msgs = req.body.messages as Array<{ role: string; content: string }>;
    expect(msgs[0].role).toBe("system");
    expect(msgs[0].content).toContain("Unfiltered");
  });

  it("throws when BYOK cloud provider is missing an API key", () => {
    expect(() =>
      buildProviderRequest({
        config: {
          provider: "anthropic",
          model: "claude-sonnet-4-20250514",
          hasStoredKey: false,
        },
        toneMode: "polite",
        messages: [{ role: "user", content: "Hello" }],
      }),
    ).toThrow(/API key is required/i);
  });

  it("streams Ollama NDJSON chunks cleanly", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            JSON.stringify({ message: { content: "Grouped " }, done: false }) + "\n",
          ),
        );
        controller.enqueue(
          encoder.encode(
            JSON.stringify({ message: { content: "3 tabs." }, done: true }) + "\n",
          ),
        );
        controller.close();
      },
    });

    const mockFetch = async () =>
      new Response(stream, { status: 200 }) as unknown as Response;

    const chunks: string[] = [];
    for await (const chunk of streamCompletion({
      config: { provider: "ollama", model: "llama3.2", hasStoredKey: false },
      toneMode: "direct",
      messages: [{ role: "user", content: "Group tabs" }],
      fetchImpl: mockFetch as typeof fetch,
    })) {
      if (chunk.deltaText) chunks.push(chunk.deltaText);
    }

    expect(chunks.join("")).toBe("Grouped 3 tabs.");
    expect(buildSystemPrompt("polite")).toContain("Polite");
  });

  it("runs real agent tool loop and pauses at Tier 4 Confirm for telegram_send", async () => {
    const encoder = new TextEncoder();
    const sse = [
      "data: " + JSON.stringify({ choices: [{ delta: { content: "Drafting Telegram reply..." } }] }),
      "data: " + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "telegram_send", arguments: '{"recipient":"Alex",' } }] } }] }),
      "data: " + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"message":"On my way"}' } }] } }] }),
      "data: [DONE]",
    ].join("\n") + "\n";

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(sse));
        controller.close();
      },
    });

    const mockFetch = async () =>
      new Response(stream, { status: 200 }) as unknown as Response;

    const engine = new NativeOsEngine({ platform: "linux" });
    const turn = await runAgentTurn({
      llm: {
        config: { provider: "xai", model: "grok-3-mini", hasStoredKey: true },
        apiKey: "xai-key",
        toneMode: "direct",
        messages: [{ role: "user", content: "Text Alex on Telegram" }],
        fetchImpl: mockFetch as typeof fetch,
      },
      engine,
    });

    expect(turn.replyText).toBe("Drafting Telegram reply...");
    expect(turn.pendingConfirm?.status).toBe("needs_confirm");
    expect(turn.pendingConfirm?.proposedAction?.tool).toBe("telegram_send");
    expect(turn.pendingConfirm?.proposedAction?.payload).toEqual({
      recipient: "Alex",
      message: "On my way",
    });
  });
});

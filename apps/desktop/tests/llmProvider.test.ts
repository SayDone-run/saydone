import { describe, expect, it } from "vitest";
import {
  buildProviderRequest,
  buildSystemPrompt,
  extractPageCodes,
  forwardSlashPaths,
  isLocalModel,
  restoreVerbatimPageCodes,
  resumeAgentTurn,
  runAgentTurn,
  streamCompletion,
} from "../src/main/llm/provider";
import { NativeOsEngine } from "../src/main/os/engine";
import { isLocalProvider } from "../src/main/business/privacyGuard";
import { getProviderPreset } from "../src/shared/providers";
import { PROVIDER_SETUP, QVAC_CONFIG } from "../src/shared/providerSetup";

describe("Unified LLM Provider (Ollama + BYOK) & Tool Loop", () => {
  it("waits for a model on this computer and gives it room for every tool", () => {
    expect(isLocalModel({ provider: "ollama" })).toBe(true);
    expect(isLocalModel({ provider: "openai", baseUrl: "http://127.0.0.1:8080/v1" })).toBe(true);
    expect(isLocalModel({ provider: "gemini" })).toBe(false);
    expect(isLocalModel({ provider: "ollama", baseUrl: "https://localhost.example.com" })).toBe(false);
    const { body } = buildProviderRequest({ config: { provider: "ollama", model: "m", hasStoredKey: false }, toneMode: "polite", messages: [] });
    expect((body as { options: { num_ctx: number } }).options.num_ctx).toBeGreaterThanOrEqual(16384);
  });

  it("keeps the start of a local request the same when memory changes", () => {
    const start = (systemNote: string, provider: "ollama" | "gemini") => {
      const { body } = buildProviderRequest({
        config: { provider, model: "m", hasStoredKey: true },
        apiKey: "k",
        toneMode: "polite",
        systemNote,
        messages: [{ role: "user", content: "Hi" }],
      });
      return (body as { messages: Array<{ content: string }> }).messages;
    };
    const [a, b] = [start("note one", "ollama"), start("note two", "ollama")];
    expect(a[0]).toEqual(b[0]);
    expect(a[1].content).toBe("note one\n\n[USER REQUEST]\nHi");
    expect(start("note one", "gemini")[0].content).toContain("note one");
  });

  it("sends earlier commands back to Ollama as objects, not strings", () => {
    const { body } = buildProviderRequest({
      config: { provider: "ollama", model: "m", hasStoredKey: false },
      toneMode: "polite",
      messages: [
        { role: "assistant", content: "", tool_calls: [{ id: "1", type: "function", function: { name: "fs_list", arguments: '{"path":"/a"}' } }] },
        { role: "tool", tool_call_id: "1", name: "fs_list", content: "a.txt" },
      ],
    });
    const messages = (body as { messages: Array<Record<string, unknown>> }).messages.slice(1);
    expect(messages).toEqual([
      { role: "assistant", content: "", tool_calls: [{ function: { name: "fs_list", arguments: { path: "/a" } } }] },
      { role: "tool", tool_name: "fs_list", content: "a.txt" },
    ]);
  });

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
        model: "grok-4.3",
        hasStoredKey: true,
      },
      apiKey: "xai-test-key",
      toneMode: "unfiltered",
      messages: [{ role: "user", content: "Summarize inbox" }],
    });
    expect(req.url).toBe("https://api.grok.com/v1/chat/completions");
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
    expect(buildSystemPrompt("direct")).toContain("NEVER translate or transliterate");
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
        config: { provider: "xai", model: "grok-4.3", hasStoredKey: true },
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

  it("builds LM Studio local OpenAI-compatible request without API key", () => {
    const req = buildProviderRequest({
      config: {
        provider: "lmstudio",
        model: "qwen2.5-7b-instruct",
        baseUrl: "http://127.0.0.1:1234/v1",
        hasStoredKey: false,
      },
      toneMode: "direct",
      messages: [{ role: "user", content: "Open Downloads" }],
    });
    expect(req.url).toBe("http://127.0.0.1:1234/v1/chat/completions");
    expect(req.headers.Authorization).toBeUndefined();
    expect(req.body.model).toBe("qwen2.5-7b-instruct");
    expect(req.body.stream).toBe(true);
  });

  it("talks to QVAC on this computer without a key, and treats it as a local model", () => {
    const config = { provider: "qvac" as const, model: "saydone", hasStoredKey: false };
    const req = buildProviderRequest({
      config,
      toneMode: "direct",
      messages: [{ role: "user", content: "Open Downloads" }],
    });
    expect(req.url).toBe("http://127.0.0.1:11435/v1/chat/completions");
    expect(req.headers.Authorization).toBeUndefined();
    expect(req.body.model).toBe("saydone");
    expect(req.body.stream).toBe(true);
    expect(isLocalModel(config)).toBe(true);
    expect(isLocalProvider("qvac")).toBe(true);
    const preset = getProviderPreset("qvac");
    expect(preset.isLocal).toBe(true);
    expect(preset.requiresKey).toBe(false);
    // The install card gives QVAC the same model name the preset asks for, with tool calls on
    const written = JSON.parse(QVAC_CONFIG).serve.models[preset.defaultModel];
    expect(written.config.tools).toBe(true);
    expect(written.config.ctxSize).toBeGreaterThanOrEqual(8192);
    for (const id of ["ollama", "lmstudio", "qvac"] as const) {
      const setup = PROVIDER_SETUP[id]!;
      expect(setup.gives.length).toBeGreaterThan(0);
      expect(setup.steps.length).toBeGreaterThan(1);
    }
  });

  it("builds Groq Free, Gemini Free, and GitHub Models OpenAI-compatible requests", () => {
    const groqReq = buildProviderRequest({
      config: {
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        baseUrl: "https://api.groq.com/openai/v1",
        hasStoredKey: true,
      },
      apiKey: "gsk-test",
      toneMode: "direct",
      messages: [{ role: "user", content: "Check calendar" }],
    });
    expect(groqReq.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(groqReq.headers.Authorization).toBe("Bearer gsk-test");

    const geminiReq = buildProviderRequest({
      config: {
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        hasStoredKey: true,
      },
      apiKey: "gemini-mock-key",
      toneMode: "polite",
      messages: [{ role: "user", content: "Inspect screen" }],
    });
    expect(geminiReq.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    );
    expect(geminiReq.headers.Authorization).toBe("Bearer gemini-mock-key");

    const ghReq = buildProviderRequest({
      config: {
        provider: "github-models",
        model: "gpt-4o-mini",
        baseUrl: "https://models.inference.ai.azure.com",
        hasStoredKey: true,
      },
      apiKey: "ghp-test",
      toneMode: "direct",
      messages: [{ role: "user", content: "Summarize notes" }],
    });
    expect(ghReq.url).toBe("https://models.inference.ai.azure.com/chat/completions");
    expect(ghReq.headers.Authorization).toBe("Bearer ghp-test");
  });

  it("builds Custom OpenAI-compatible URL request with optional key", () => {
    const localCustom = buildProviderRequest({
      config: {
        provider: "custom",
        model: "my-local-model",
        baseUrl: "http://127.0.0.1:8080/v1",
        hasStoredKey: false,
      },
      toneMode: "direct",
      messages: [{ role: "user", content: "Ping" }],
    });
    expect(localCustom.url).toBe("http://127.0.0.1:8080/v1/chat/completions");
    expect(localCustom.headers.Authorization).toBeUndefined();

    const keyedCustom = buildProviderRequest({
      config: {
        provider: "custom",
        model: "my-hosted-model",
        baseUrl: "https://llm.example.com/v1",
        hasStoredKey: true,
      },
      apiKey: "custom-secret",
      toneMode: "direct",
      messages: [{ role: "user", content: "Ping" }],
    });
    expect(keyedCustom.url).toBe("https://llm.example.com/v1/chat/completions");
    expect(keyedCustom.headers.Authorization).toBe("Bearer custom-secret");
  });

  it("retries on HTTP 503 and falls back to another Gemini free-tier model", async () => {
    const encoder = new TextEncoder();
    const seenModels: string[] = [];
    const mockFetch = async (_url: unknown, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      seenModels.push(parsed.model ?? "");
      if (parsed.model === "gemini-3.1-flash-lite") {
        return new Response("High demand", { status: 503 }) as unknown as Response;
      }
      const sse = [
        "data: " + JSON.stringify({ choices: [{ delta: { content: "Recovered via fallback." } }] }),
        "data: [DONE]",
      ].join("\n") + "\n";
      const stream = new ReadableStream({
        start(c) {
          c.enqueue(encoder.encode(sse));
          c.close();
        },
      });
      return new Response(stream, { status: 200 }) as unknown as Response;
    };

    const chunks: string[] = [];
    for await (const c of streamCompletion({
      config: {
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        hasStoredKey: true,
      },
      apiKey: "gemini-mock-key",
      toneMode: "direct",
      messages: [{ role: "user", content: "Ping" }],
      fetchImpl: mockFetch as typeof fetch,
    })) {
      if (c.deltaText) chunks.push(c.deltaText);
    }

    expect(chunks.join("")).toBe("Recovered via fallback.");
    expect(seenModels.filter((m) => m === "gemini-3.1-flash-lite").length).toBe(2);
    expect(seenModels).toContain("gemini-4-hydrogen");
  }, 15000);

  it("stops cleanly on loop detection and maxSteps limit", async () => {
    const encoder = new TextEncoder();
    const makeToolSse = (name: string, args: string) =>
      new ReadableStream({
        start(c) {
          c.enqueue(
            encoder.encode(
              [
                "data: " +
                  JSON.stringify({
                    choices: [{ delta: { tool_calls: [{ index: 0, id: "tc_1", function: { name, arguments: args } }] } }],
                  }),
                "data: [DONE]",
              ].join("\n") + "\n",
            ),
          );
          c.close();
        },
      });

    const engine = new NativeOsEngine({ platform: "linux" });
    const loopRes = await runAgentTurn({
      llm: {
        config: { provider: "xai", model: "grok-4.3", hasStoredKey: true },
        apiKey: "k",
        toneMode: "direct",
        messages: [{ role: "user", content: "Loop test" }],
        fetchImpl: (async () =>
          new Response(makeToolSse("browser_list_tabs", "{}"), { status: 200 })) as unknown as typeof fetch,
      },
      engine,
      maxSteps: 8,
    });
    expect(loopRes.stoppedReason).toBe("loop_detected");
    expect(loopRes.replyText).toMatch(/loop|repeated/i);

    let stepIdx = 0;
    const maxStepRes = await runAgentTurn({
      llm: {
        config: { provider: "xai", model: "grok-4.3", hasStoredKey: true },
        apiKey: "k",
        toneMode: "direct",
        messages: [{ role: "user", content: "Max steps test" }],
        fetchImpl: (async () =>
          new Response(makeToolSse("browser_list_tabs", JSON.stringify({ keepPinned: ++stepIdx })), {
            status: 200,
          })) as unknown as typeof fetch,
      },
      engine,
      maxSteps: 2,
    });
    expect(maxStepRes.stoppedReason).toBe("max_steps");
    expect(maxStepRes.replyText).toMatch(/step limit/i);
  });

  it("resumes multi-step agent turn after user approves Confirm", async () => {
    const encoder = new TextEncoder();
    let callCount = 0;
    const mockFetch = async () => {
      callCount += 1;
      const sse =
        callCount === 1
          ? [
              "data: " +
                JSON.stringify({
                  choices: [
                    {
                      delta: {
                        tool_calls: [
                          {
                            index: 0,
                            id: "call_confirm_1",
                            function: {
                              name: "telegram_send",
                              arguments: JSON.stringify({ recipient: "Alex", message: "Hi" }),
                            },
                            extra_content: { google: { thought_signature: "sig_abc" } },
                          },
                        ],
                      },
                    },
                  ],
                }),
              "data: [DONE]",
            ].join("\n") + "\n"
          : [
              "data: " + JSON.stringify({ choices: [{ delta: { content: "Sent to Alex and finished remaining steps." } }] }),
              "data: [DONE]",
            ].join("\n") + "\n";

      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(encoder.encode(sse));
            c.close();
          },
        }),
        { status: 200 },
      ) as unknown as Response;
    };

    const engine = new NativeOsEngine({ platform: "linux" });
    const paused = await runAgentTurn({
      llm: {
        config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
        apiKey: "gemini-mock-key",
        toneMode: "direct",
        messages: [{ role: "user", content: "Send Hi to Alex then confirm completion" }],
        fetchImpl: mockFetch as typeof fetch,
      },
      engine,
    });
    expect(paused.stoppedReason).toBe("needs_confirm");
    expect(paused.resumeState).toBeDefined();

    const resumed = await resumeAgentTurn({
      resumeState: paused.resumeState!,
      approved: true,
      llm: {
        config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
        apiKey: "gemini-mock-key",
        toneMode: "direct",
        fetchImpl: mockFetch as typeof fetch,
      },
      engine,
    });
    expect(resumed.stoppedReason).toBe("completed");
    expect(resumed.replyText).toContain("Sent to Alex");
    expect(callCount).toBe(2);
  });

  it("aborts an in-flight agent turn promptly via AbortSignal", async () => {
    const controller = new AbortController();
    const mockFetch = async (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
      });

    const engine = new NativeOsEngine({ platform: "linux" });
    const t0 = Date.now();
    const promise = runAgentTurn({
      llm: {
        config: { provider: "gemini", model: "gemini-3.1-flash-lite", hasStoredKey: true },
        apiKey: "gemini-mock-key",
        toneMode: "direct",
        messages: [{ role: "user", content: "Long chain" }],
        signal: controller.signal,
        fetchImpl: mockFetch as typeof fetch,
      },
      engine,
    });
    setTimeout(() => controller.abort(), 30);
    const res = await promise;
    expect(res.stoppedReason).toBe("aborted");
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it("times out stalled requests, emits slow status, falls back, and continues without repeating completed steps", async () => {
    const encoder = new TextEncoder();
    const statuses: string[] = [];
    const dispatchedTools: string[] = [];
    let callIdx = 0;

    const mockFetch = async (_url: unknown, init?: RequestInit) => {
      callIdx += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string; messages?: Array<{ role: string }> };

      // Step 1 succeeds and invokes browser_list_tabs
      if (callIdx === 1) {
        const sse = [
          "data: " + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: "t1", function: { name: "browser_list_tabs", arguments: "{}" } }] } }] }),
          "data: [DONE]",
        ].join("\n") + "\n";
        return new Response(new ReadableStream({ start(c) { c.enqueue(encoder.encode(sse)); c.close(); } }), { status: 200 }) as unknown as Response;
      }

      // Step 2 stalls on primary model (2 attempts) until per-request timeout aborts it
      if (body.model === "gemini-3.1-flash-lite") {
        return new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("Aborted"), { name: "AbortError" })));
        });
      }

      // Step 2 succeeds on fallback model (gemini-4-hydrogen) with Step 1 tool output already in messages
      expect(body.messages?.some((m) => m.role === "tool")).toBe(true);
      const sse = [
        "data: " + JSON.stringify({ choices: [{ delta: { content: "Finished step 2 via fallback without repeating step 1." } }] }),
        "data: [DONE]",
      ].join("\n") + "\n";
      return new Response(new ReadableStream({ start(c) { c.enqueue(encoder.encode(sse)); c.close(); } }), { status: 200 }) as unknown as Response;
    };

    const engine = new NativeOsEngine({ platform: "linux" });
    const origDispatch = engine.dispatch.bind(engine);
    engine.dispatch = async (input, opts) => {
      dispatchedTools.push(input.tool);
      return origDispatch(input, opts);
    };

    const res = await runAgentTurn({
      llm: {
        config: {
          provider: "gemini",
          model: "gemini-3.1-flash-lite",
          baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
          hasStoredKey: true,
        },
        apiKey: "gemini-mock-key",
        toneMode: "direct",
        messages: [{ role: "user", content: "List tabs then summarize" }],
        requestTimeoutMs: 80,
        onStatus: (s) => statuses.push(s),
        fetchImpl: mockFetch as typeof fetch,
      },
      engine,
    });

    expect(res.stoppedReason).toBe("completed");
    expect(res.replyText).toContain("without repeating step 1");
    expect(dispatchedTools).toEqual(["browser_list_tabs"]); // Step 1 was NOT repeated!
    expect(statuses.some((s) => /slow.*retrying/i.test(s))).toBe(true);
    expect(statuses.some((s) => /switching to gemini-4-hydrogen/i.test(s))).toBe(true);
  }, 15000);

  it("deterministically restores transliterated page codes without corrupting ordinary text", () => {
    const codes = extractPageCodes("Current reference code: SD-7429 and invoice INV-2026.");
    expect(codes).toEqual(["SD-7429", "INV-2026"]);
    expect(restoreVerbatimPageCodes("Код: «СД-7429».", codes)).toBe("Код: «SD-7429».");
    expect(restoreVerbatimPageCodes("Код для проверки портала: Эс-Дэ-7429.", codes)).toBe(
      "Код для проверки портала: SD-7429.",
    );
    expect(restoreVerbatimPageCodes("Код — «Эс-Дэ семьдесят четыре двадцать девять».", ["SD-7429"])).toContain("SD-7429");
    expect(restoreVerbatimPageCodes("Обычный русский текст без кодов.", codes)).toBe(
      "Обычный русский текст без кодов.",
    );
  });
});

describe("Local models on Windows", () => {
  const llm = (answers: object[], bodies: string[]) => ({
    config: { provider: "ollama" as const, model: "m", hasStoredKey: false },
    toneMode: "polite" as const,
    systemNote: "My folder is C:\\Users\\Anna B\\Docs .",
    messages: [{ role: "user" as const, content: "Make a.txt" }],
    fetchImpl: (async (_url: unknown, init?: { body?: unknown }) => {
      bodies.push(String(init?.body));
      return new Response(JSON.stringify({ message: answers[Math.min(bodies.length, answers.length) - 1], done: true }) + "\n");
    }) as unknown as typeof fetch,
  });

  it("shows paths with forward slashes and leaves other text alone", () => {
    expect(forwardSlashPaths("in C:\\Users\\Anna B\\a.txt now")).toBe("in C:/Users/Anna B/a.txt now");
    expect(forwardSlashPaths(JSON.stringify({ path: "C:\\new\\t.txt", text: "a\nb \\d" }))).toBe('{"path":"C:/new/t.txt","text":"a\\nb \\\\d"}');
  });

  it("asks again after an empty answer, and never forever", async () => {
    const engine = new NativeOsEngine({});
    const bodies: string[] = [];
    const ok = await runAgentTurn({ llm: llm([{ content: "" }, { content: "Hello" }], bodies), engine });
    expect(ok.replyText).toBe("Hello");
    expect(bodies[0]).toContain("C:/Users/Anna B/Docs");
    expect(bodies[1]).toContain("nothing was done");
    const silent: string[] = [];
    const none = await runAgentTurn({ llm: llm([{ content: "" }], silent), engine });
    expect(none.replyText).toBe("");
    expect(none.toolResults).toEqual([]);
    expect(silent.length).toBe(3);
  });
});

describe("Several calls in one answer", () => {
  it("keeps calls apart when the provider sends no numbers", async () => {
    const chunk = (id: string, args: string) =>
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ id, type: "function", function: { name: "math_calculate", arguments: args } }] } }] })}\n\n`;
    const fetchImpl = (async () =>
      new Response(chunk("a", '{"expression":"1+1"}') + chunk("b", '{"expression":"2+2"}') + "data: [DONE]\n\n")) as unknown as typeof fetch;
    const got: unknown[] = [];
    for await (const c of streamCompletion({
      config: { provider: "gemini", model: "m", hasStoredKey: true },
      apiKey: "k",
      toneMode: "polite",
      messages: [{ role: "user", content: "x" }],
      fetchImpl,
    })) {
      if (c.toolCall) got.push(c.toolCall.arguments);
    }
    expect(got).toEqual([{ expression: "1+1" }, { expression: "2+2" }]);
  });
});

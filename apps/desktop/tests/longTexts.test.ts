import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildProviderRequest, linesAbout, pastedText, runAgentTurn } from "../src/main/llm/provider";
import { NativeOsEngine } from "../src/main/os/engine";
import { dropLoops, splitAtPauses, wavToSamples } from "../src/main/voice/localWhisper";

type Body = { system?: string; options?: { num_ctx: number }; messages: Array<{ role: string; content: unknown }> };
const reply = (lines: object[], prefix = "") => new Response(lines.map((l) => prefix + JSON.stringify(l) + "\n").join("\n"));

describe("Long texts", () => {
  const ollama = { provider: "ollama" as const, model: "long-test", hasStoredKey: false };
  const context = (content: string) =>
    (buildProviderRequest({ config: ollama, toneMode: "polite", messages: [{ role: "user", content }] }).body as Body).options!.num_ctx;

  it("gives a local model room for the whole request, and says so when it cannot", () => {
    expect(context("Привет")).toBe(16_384);
    expect(context("слово ".repeat(8_000))).toBe(32_768);
    // Shrinking again would reload the model.
    expect(context("Привет")).toBe(32_768);
    expect(() => context("слово ".repeat(60_000))).toThrow(/too long/);
  });

  it("reads every part of a long document and never hides that a part was cut", async () => {
    const dir = await fs.mkdtemp(path.join(os.homedir(), ".saydone-long-"));
    try {
      const file = path.join(dir, "book.txt");
      const line = "Обычная строка отчёта без важных сведений.\n";
      await fs.writeFile(file, line.repeat(600) + "Код сейфа 7351.\n" + line.repeat(600) + "Подпись: Анна Берг.\n");
      const seen: string[] = [];
      let step = 0;
      const fetchImpl = (async (_u: unknown, init: { body: string }) => {
        const body = JSON.parse(init.body) as Body;
        const last = String(body.messages[body.messages.length - 1].content);
        if (String(body.messages[0].content).startsWith("You read one part")) {
          seen.push(last);
          const found = ["Код сейфа 7351", "Анна Берг"].filter((f) => last.includes(f));
          return reply([{ message: { content: found.join(", ") || "NOTHING" }, done: true }]);
        }
        step += 1;
        if (step === 1) return reply([{ message: { tool_calls: [{ function: { name: "fs_read_document", arguments: { path: file, maxChars: 24_000 } } }] }, done: true }]);
        if (step === 2) {
          const json = JSON.parse(last.split("\n")[1]) as { content: string; hasMore: boolean; nextOffset: number };
          expect(json.hasMore).toBe(true);
          expect(json.nextOffset).toBe(json.content.length);
          return reply([{ message: { tool_calls: [{ function: { name: "doc_ask_whole", arguments: { path: file, question: "Код и подпись?" } } }] }, done: true }]);
        }
        return reply([{ message: { content: last }, done: true }]);
      }) as unknown as typeof fetch;
      const turn = await runAgentTurn({
        llm: { config: ollama, toneMode: "polite", messages: [{ role: "user", content: "Найди код и подпись" }], fetchImpl },
        engine: new NativeOsEngine({}),
      });
      expect(seen.length).toBeGreaterThan(3);
      expect(turn.replyText).toContain("Код сейфа 7351");
      expect(turn.replyText).toContain("Анна Берг");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("saves a long text word for word without the model retyping it", async () => {
    const text = Array.from({ length: 60 }, (_, i) => `Строка ${i + 1} моего дневника, со своими «кавычками» и числом ${i * 37}.`).join("\n");
    const saved: unknown[] = [];
    let step = 0;
    const fetchImpl = (async (_u: unknown, init: { body: string }) => {
      const body = JSON.parse(init.body) as Body;
      if (++step > 1) return reply([{ message: { content: "Сохранено" }, done: true }]);
      expect(String(body.messages[body.messages.length - 1].content)).toContain("{{PASTED_TEXT}}");
      return reply([{ message: { tool_calls: [{ function: { name: "fs_create_document", arguments: { path: "/a.txt", content: "{{PASTED_TEXT}}" } } }] }, done: true }]);
    }) as unknown as typeof fetch;
    const engine = { dispatch: async (c: { payload: { content: string } }) => (saved.push(c.payload.content), { status: "executed", tier: "tier1_native_api", output: {} }) };
    await runAgentTurn({
      llm: { config: ollama, toneMode: "polite", messages: [{ role: "user", content: `Сохрани этот текст в файл a.txt:\n\n${text}` }], fetchImpl },
      engine: engine as unknown as NativeOsEngine,
    });
    expect(saved).toEqual([text]);
    expect(pastedText(`${text}\nСохрани это в файл`)).toBe(text);
    expect(pastedText("Открой: файл")).toBeNull();
    expect(pastedText(`Сохрани это в файл\n${text}`)).toBe(text);
    expect(pastedText(`${text}\n\nсохрани в файл, пожалуйста.`)).toBe(text);
    // Nothing tells the request from the text here, so no line is cut off.
    expect(pastedText(text)).toBeNull();
    const story = Array.from({ length: 4 }, (_, i) => `Абзац ${i}. ${"Длинная история про поездку. ".repeat(14).trim()}`).join("\n\n");
    expect(pastedText(`Переведи на английский: ${story}`)).toBe(story);
    expect(pastedText(`${story}\n\nПереведи это на английский`)).toBe(story);
  });

  it("finds the rare line a question is about", () => {
    const doc = Array.from({ length: 300 }, (_, i) => `Раздел ${i}. Отдел работал по графику.`).join("\n") + "\nНовый директор: Ева Калниня.";
    expect(linesAbout(doc, "Кто новый директор отдела?")).toEqual(["Новый директор: Ева Калниня."]);
  });

  it("runs tools with Claude: arguments arrive in pieces and results go back as blocks", async () => {
    const bodies: Body[] = [];
    const calls: unknown[] = [];
    const fetchImpl = (async (_u: unknown, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Body);
      if (bodies.length > 1) return reply([{ type: "content_block_delta", index: 0, delta: { text: "Готово" } }], "data: ");
      return reply([
        { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t1", name: "fs_list", input: {} } },
        { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"path":' } },
        { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '"/a"}' } },
      ], "data: ");
    }) as unknown as typeof fetch;
    const engine = { dispatch: async (c: { payload: unknown }) => (calls.push(c.payload), { status: "executed", tier: "tier1_native", output: { files: [] } }) };
    const turn = await runAgentTurn({
      llm: { config: { provider: "anthropic", model: "m", hasStoredKey: true }, apiKey: "k", toneMode: "polite", messages: [{ role: "user", content: "Покажи" }], fetchImpl },
      engine: engine as unknown as NativeOsEngine,
    });
    expect(turn.replyText).toBe("Готово");
    expect(calls).toEqual([{ path: "/a" }]);
    expect(bodies[1].messages[1]).toEqual({ role: "assistant", content: [{ type: "tool_use", id: "t1", name: "fs_list", input: { path: "/a" } }] });
    expect(bodies[1].messages[2].content).toMatchObject([{ type: "tool_result", tool_use_id: "t1" }]);
  });
});

describe("Microphone sound", () => {
  it("reads WAV at any rate and refuses other formats", () => {
    const wav = Buffer.alloc(44 + 8);
    wav.write("RIFF"); wav.writeUInt32LE(44, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8_000, 24); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(8, 40);
    wav.writeInt16LE(16_384, 44); wav.writeInt16LE(0, 46);
    expect(Array.from(wavToSamples(wav)!).slice(0, 3)).toEqual([0.5, 0.25, 0]);
    expect(wavToSamples(Buffer.from("not a sound"))).toBeNull();
  });

  it("cuts long speech only at pauses and keeps all of it", () => {
    const sound = new Float32Array(70 * 16_000).map((_, i) => (Math.floor(i / 16_000) % 10 === 9 ? 0 : 0.5));
    const pieces = splitAtPauses(sound);
    expect(pieces.reduce((n, p) => n + p.length, 0)).toBe(sound.length);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(28 * 16_000);
    for (const p of pieces.slice(0, -1)) expect(p[p.length - 1]).toBe(0);
  });

  it("drops endless repeats but keeps normal ones", () => {
    expect(dropLoops("Позвонить клиенту и ток" + "-ток".repeat(200))).toBe("Позвонить клиенту и ток");
    expect(dropLoops("Да, да, да, конечно")).toBe("Да, да, да, конечно");
  });
});

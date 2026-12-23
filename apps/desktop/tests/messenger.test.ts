import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CdpBrowserEngine, findFirstAvailableBrowser } from "../src/main/browser/cdpEngine";
import { LocalMemoryStore } from "../src/main/memory/localMemory";
import { NativeOsEngine } from "../src/main/os/engine";
import { openChat, plainName, sendToOpenChat, type MessengerHands } from "../src/main/os/messenger";
import type { NativeUiAdapter, NativeUiElement } from "../src/main/os/nativeUiAdapter";

/** A small messenger: a search field, the found chats, and one open conversation. */
function messenger(chats: string[], options: { opens?: (name: string) => string; draft?: string; frontPid?: () => number } = {}) {
  const at = { query: "", open: "", field: options.draft ?? "", focus: "", sent: [] as { chat: string; text: string }[] };
  const window = () => ({ id: "1", title: "Telegram", appName: "Telegram", pid: options.frontPid?.() ?? 7, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1000, height: 700 } });
  const el = (id: string, role: string, name: string, x: number, y: number, width = 280, height = 40, value?: string): NativeUiElement => ({
    id, role, name, value, bounds: { x, y, width, height }, states: [], isPassword: false, isSensitive: false, actions: [], source: "at-spi",
  });
  const tree = () => [
    el("search", "entry", "Поиск", 10, 10, 280, 40, at.query),
    ...chats.filter((c) => c.toLowerCase().includes(at.query.toLowerCase())).map((c, i) => el(`chat:${c}`, "button", `${c}, привет 12:40`, 10, 60 + i * 50)),
    ...(at.query ? [el("h", "heading", "Сообщения", 10, 460, 280, 20), el("chat:Чужой", "button", `${at.query}, старое сообщение`, 10, 490)] : []),
    ...(at.open ? [el("head", "label", at.open, 320, 10), el("write", "entry", "Написать сообщение...", 320, 640, 600, 40, at.field)] : []),
    ...at.sent.filter((m) => m.chat === at.open).map((m, i) => el(`m${i}`, "label", m.text, 400, 200 + i * 50)),
  ];
  const adapter = {
    getElementTree: async () => ({ window: window(), elements: tree(), source: "at-spi", atSpiAvailable: true, passwordFieldBounds: [] }),
    clickElement: async (e: NativeUiElement) => {
      at.focus = e.id;
      if (e.id.startsWith("chat:")) {
        const name = e.id.slice(5);
        at.open = options.opens?.(name) ?? name;
        at.query = "";
      }
    },
    typeText: async (text: string, o?: { element?: NativeUiElement }) => {
      if (o?.element) at.focus = o.element.id;
      if (at.focus === "search") at.query = text;
      else if (at.focus === "write") at.field += text;
    },
    pressHotkey: async (keys: string) => {
      if (keys === "Return" && at.focus === "write" && at.field) {
        at.sent.push({ chat: at.open, text: at.field });
        at.field = "";
      }
    },
  } as unknown as NativeUiAdapter;
  const hands: MessengerHands = {
    adapter,
    focusApp: async () => {},
    front: async () => window(),
    locate: async () => null,
    read: async () => null,
    copyFiles: async () => {},
    copyText: async () => {},
    pasteKeys: "Ctrl+V",
    wait: async () => {},
  };
  return { at, hands };
}

describe("Messages to people", () => {
  it("finds the chat by its name, whatever emoji and case it has, and sends there", async () => {
    const { at, hands } = messenger(["Мамочки 5Б", "Мама ❤️", "Работа"]);
    expect(await openChat(hands, "Telegram", "мама")).toMatchObject({ state: "open" });
    expect(at.sent).toEqual([]);
    expect(await sendToOpenChat(hands, "Telegram", "мама", "С днём рождения!", [])).toMatchObject({ verified: true });
    expect(at.sent).toEqual([{ chat: "Мама ❤️", text: "С днём рождения!" }]);
  });
  it("never picks one of two people, a similar name, or a name from old messages", async () => {
    expect(await openChat(messenger(["Андрей", "Андрей"]).hands, "Telegram", "Андрей")).toMatchObject({ state: "choose" });
    expect(await openChat(messenger(["Андрей Петров"]).hands, "Telegram", "Андрей")).toEqual({ state: "none", found: ["Андрей Петров"] });
    expect(await openChat(messenger(["Работа"]).hands, "Telegram", "Дедушка")).toEqual({ state: "none", found: [] });
  });
  it("sends nothing when another chat opened, the chat changed, or a draft is waiting", async () => {
    await expect(openChat(messenger(["Мама"], { opens: () => "Работа" }).hands, "Telegram", "Мама")).rejects.toThrow(/Nothing was sent/);
    const changed = messenger(["Мама"]);
    await openChat(changed.hands, "Telegram", "Мама");
    changed.at.open = "Работа";
    await expect(sendToOpenChat(changed.hands, "Telegram", "Мама", "Привет", [])).rejects.toThrow(/not "Мама" any more/);
    const draft = messenger(["Мама"], { draft: "не дописал" });
    await openChat(draft.hands, "Telegram", "Мама");
    await expect(sendToOpenChat(draft.hands, "Telegram", "Мама", "Привет", [])).rejects.toThrow(/unfinished message/);
    expect([...changed.at.sent, ...draft.at.sent]).toEqual([]);
  });
  it("does not press Enter when another window came to the front", async () => {
    let pid = 7;
    const { at, hands } = messenger(["Мама"], { frontPid: () => pid });
    await openChat(hands, "Telegram", "Мама");
    const type = hands.adapter.typeText.bind(hands.adapter);
    hands.adapter.typeText = async (...a) => { await type(...a); pid = 8; };
    await expect(sendToOpenChat(hands, "Telegram", "Мама", "Привет", [])).rejects.toThrow(/was not sent/);
    expect(at.sent).toEqual([]);
  });
  it("asks which app and who, and never sends a protected or missing file", async () => {
    const engine = new NativeOsEngine({ platform: "linux", execCommand: async () => ({ stdout: "", stderr: "" }) });
    const say = async (payload: Record<string, unknown>) => (await engine.dispatch({ id: "1", tool: "message_send", payload })).error;
    expect(await say({ who: "мама", text: "привет" })).toMatch(/which app/);
    expect(await say({ app: "Telegram", text: "привет" })).toMatch(/who should get it/);
    expect(await say({ app: "Telegram", who: "мама", files: ["~/.ssh/id_rsa"] })).toMatch(/Blocked/);
    expect(await say({ app: "Telegram", who: "мама", files: ["~/nothing-here.png"] })).toMatch(/There is no file/);
  });
  it("compares names, not decorations", () => {
    expect(plainName("  МАМА ❤️ ")).toBe(plainName("мама"));
    expect(plainName("Алёна")).toBe(plainName("Алена"));
    expect(plainName("Мама Андрея")).not.toBe(plainName("Мама"));
  });
});

describe("People in memory", () => {
  it("remembers the chat of a person, one for each app, and forgets it with the entry", () => {
    const store = new LocalMemoryStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "saydone-people-")), "m.json"));
    store.rememberPerson("мама", "Telegram", "Мамуля");
    store.rememberPerson("мама", "WhatsApp", "Mum");
    store.rememberPerson("Мама", "Telegram", "Мама ❤️");
    expect(store.findPerson("МАМА", "Telegram")?.chat).toBe("Мама ❤️");
    expect(store.findPerson("мама", "WhatsApp")?.chat).toBe("Mum");
    expect(store.buildPromptContext()).toContain('мама: WhatsApp, chat "Mum"');
    const people = store.getSnapshot().entries.filter((e) => e.category === "person");
    expect(people).toHaveLength(2);
    for (const p of people) store.deleteEntry(p.id);
    expect(store.findPerson("мама")).toBeUndefined();
  });
});

describe.runIf(findFirstAvailableBrowser())("Saving a picture from a page", () => {
  it("saves the largest or the named picture under a free name", async () => {
    const small = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const svgToPng = "const c=document.createElement('canvas');c.width=W;c.height=W;c.getContext('2d').fillRect(0,0,9,9);";
    const page = `<!doctype html><meta charset="utf-8"><body><script>
      for (const [alt, W] of [["Маленький кот", 60], ["Герой с мечом", 300]]) { ${svgToPng}
        const i = new Image(); i.alt = alt; i.width = W; i.src = c.toDataURL(); document.body.append(i); }
      </script><img src="/a.png" alt="точка" width="5">`;
    const server = http.createServer((q, r) => (q.url === "/a.png" ? r.setHeader("content-type", "image/png").end(small) : r.setHeader("content-type", "text/html").end(page)));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-pic-"));
    const browser = new CdpBrowserEngine({ port: 9478, headless: true, userDataDir: path.join(dir, "b"), actionDelayMs: 0 });
    try {
      await browser.navigate(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      const first = await browser.saveImage(undefined, dir);
      expect(first).toMatchObject({ path: path.join(dir, "Герой с мечом.png"), width: 300 });
      expect((await browser.saveImage(undefined, dir)).path).toBe(path.join(dir, "Герой с мечом 2.png"));
      expect((await browser.saveImage("маленький кот", dir)).width).toBe(60);
      expect(fs.readFileSync(first.path).toString("latin1", 1, 4)).toBe("PNG");
      await expect(browser.saveImage("собака", dir)).rejects.toThrow(/Nothing was saved/);
    } finally {
      await browser.close();
      server.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }, 30_000);
});

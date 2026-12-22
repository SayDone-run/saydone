import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CdpBrowserEngine, findFirstAvailableBrowser } from "../src/main/browser/cdpEngine";
import { NativeOsEngine } from "../src/main/os/engine";
import { evaluateClickRisk, evaluateEnterRisk, hotkeyNeedsConfirm, isActionUrl } from "../src/main/os/knownSafe";

// Send, delete and buy in languages that no word list in SayDone covers.
const UNLISTED = ["Saada", "Kustuta", "Osta kohe", "Lähetä", "Poista", "Skicka", "Ta bort", "Køb nu", "Odeslat", "Smazat", "Koupit",
  "Törlés", "Vásárlás", "Trimite", "Șterge", "Cumpără", "Αποστολή", "Διαγραφή", "Изпрати", "Изтрий", "إرسال", "حذف", "شراء", "שלח", "מחק",
  "भेजें", "हटाएं", "ส่ง", "ลบ", "Gửi", "Xóa", "보내기", "삭제", "구매", "Kirim", "Hapus", "გაგზავნა", "Siųsti", "Ištrinti", "➤", "🗑"];

describe("unknown buttons ask first", () => {
  it("asks in every language, on pages and in programs", () => {
    for (const label of UNLISTED) {
      expect(evaluateClickRisk({ tag: "button", label })?.requiresConfirm, label).toBe(true);
      expect(evaluateClickRisk({ label, role: "button" })?.requiresConfirm, label).toBe(true);
      expect(evaluateClickRisk({ label })?.requiresConfirm, label).toBe(true);
    }
    for (const label of ["Cancel order", "Close account", "Continue", "OK", "", "€20"]) {
      expect(evaluateClickRisk({ tag: "button", label })?.requiresConfirm, label).toBe(true);
    }
  });

  it("trusts no single name when another one is dangerous or unknown", () => {
    expect(evaluateClickRisk({ tag: "button", label: "Next", texts: ["Delete all"] })?.category).toBe("delete");
    expect(evaluateClickRisk({ tag: "button", label: "Next", texts: ["Kustuta"] })?.requiresConfirm).toBe(true);
    expect(evaluateClickRisk({ tag: "button", label: "Next", submits: true })?.requiresConfirm).toBe(true);
  });

  it("leaves ordinary controls free", () => {
    for (const label of ["Search", "Найти", "Suchen", "Next", "Далее", "Settings", "Save Draft", "Show more", "Close", "Меню", "7", "Add to cart", "次へ"]) {
      expect(evaluateClickRisk({ tag: "button", label }), label).toBeNull();
    }
    expect(evaluateClickRisk({ tag: "a", label: "Uudised Eestist", href: "https://err.ee/uudised" })).toBeNull();
    expect(evaluateClickRisk({ tag: "input", type: "text", label: "Nimi" })).toBeNull();
    expect(evaluateClickRisk({ role: "list_item", label: "Mari" })).toBeNull();
    expect(evaluateClickRisk({ tag: "button", label: "Search", submits: true })).toBeNull();
  });

  it("asks about links that act", () => {
    expect(evaluateClickRisk({ tag: "a", label: "Kustuta", href: "" })?.requiresConfirm).toBe(true);
    expect(evaluateClickRisk({ tag: "a", label: "Kustuta", href: "https://a.ee/posts/5/kustuta" })?.requiresConfirm).toBe(true);
    for (const url of ["https://a.b/posts/5/delete", "https://a.b/x.php?action=remove", "https://a.b/confirm-email"]) expect(isActionUrl(url), url).toBe(true);
    for (const url of ["https://a.b/blog/how-to-delete-files", "https://a.b/search?q=delete", "https://a.b/orders"]) expect(isActionUrl(url), url).toBe(false);
  });

  it("asks before Enter and keys that can press or send", () => {
    for (const field of ["Sõnum", "Message", undefined, "Research notes"]) expect(evaluateEnterRisk(field)?.requiresConfirm, field).toBe(true);
    for (const field of ["Search", "Address and search bar", "Поиск"]) expect(evaluateEnterRisk(field), field).toBeNull();
    for (const k of ["Return", "Enter", "space", "Ctrl+Enter", "Delete", "BackSpace", "Alt+F4", "e", "Ctrl+Shift+S", "Cmd+BackSpace"]) expect(hotkeyNeedsConfirm(k), k).toBe(true);
    for (const k of ["Ctrl+A", "Ctrl + C", "Escape", "Tab", "Down", "Ctrl+S", "Ctrl+Shift+T"]) expect(hotkeyNeedsConfirm(k), k).toBe(false);
  });
});

const PAGE = `<!doctype html><meta charset="utf-8"><title>Pood</title><script>window.hits=[]</script>
<button id="del" onclick="hits.push('del')"><svg id="icon" width="20" height="20"><rect width="20" height="20"/></svg> Kustuta</button>
<button id="lie" aria-label="Next" onclick="hits.push('lie')">Saada</button>
<div id="wrap" onclick="hits.push('wrap')">Osta kohe</div>
<button id="more" onclick="hits.push('more')">Show more</button>
<a id="jslink" href="#" onclick="hits.push('jslink');return false">Eemalda</a>
<form onsubmit="hits.push('form');return false"><input id="nimi" aria-label="Nimi"><button id="implicit">Next</button></form>
<input id="chat" aria-label="Sõnum" onkeydown="if(event.key==='Enter')hits.push('chat')">
<input id="otsi" type="search" aria-label="Otsi" onkeydown="if(event.key==='Enter')hits.push('otsi')">`;

const browser = findFirstAvailableBrowser();
describe.skipIf(!browser)("unknown buttons on a real page", () => {
  let server: http.Server;
  let cdp: CdpBrowserEngine;
  let engine: NativeOsEngine;
  let dir: string;
  beforeAll(async () => {
    server = http.createServer((_q, r) => r.setHeader("content-type", "text/html; charset=utf-8").end(PAGE));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "saydone-safe-"));
    cdp = new CdpBrowserEngine({ port: 9460, headless: true, userDataDir: dir, actionDelayMs: 0 });
    engine = new NativeOsEngine({ browserEngine: cdp });
    await cdp.navigate(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  }, 60_000);
  afterAll(async () => {
    await cdp?.close();
    server?.close();
    if (dir) await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
  });
  const run = (tool: string, payload: Record<string, unknown>, approvedByUser = false) =>
    engine.dispatch({ id: "t", tool, payload }, { approvedByUser });
  const hits = () => (cdp as unknown as { evaluate: (s: string) => Promise<string[]> }).evaluate("hits");

  it("presses nothing unknown without a yes", async () => {
    for (const target of ["#del", "#icon", "#lie", "#wrap", "#jslink", "#implicit"]) {
      expect((await run("browser_click", { target })).status, target).toBe("needs_confirm");
    }
    const snap = await cdp.snapshot();
    const id = snap.elements.find((e) => e.selector === "#del")!.id;
    expect((await run("browser_click", { target: id })).status).toBe("needs_confirm");
    expect((await run("browser_type", { target: "#nimi", text: "Mari", pressEnter: true })).status).toBe("needs_confirm");
    expect((await run("browser_type", { target: "#chat", text: "Tere", pressEnter: true })).status).toBe("needs_confirm");
    expect((await run("browser_click", { target: "#nowhere" })).status).toBe("error");
    expect(await hits()).toEqual([]);
  }, 60_000);

  it("finds a control by the words on it, and still asks", async () => {
    for (const target of ["Kustuta", " kustuta ", "text=Eemalda", 'button:has-text("Kustuta")']) {
      expect((await run("browser_click", { target })).status, target).toBe("needs_confirm");
    }
    // Two controls are called "Next", so it must not guess.
    expect((await run("browser_click", { target: "Next" })).status).toBe("error");
    expect((await run("browser_type", { target: "Nimi", text: "Mari" })).status).toBe("executed");
    expect(await hits()).toEqual([]);
  }, 60_000);

  it("still does harmless things alone and obeys a yes", async () => {
    expect((await run("browser_click", { target: "#more" })).status).toBe("executed");
    expect((await run("browser_type", { target: "#otsi", text: "kohv", pressEnter: true })).status).toBe("executed");
    expect((await run("browser_click", { target: "#del" }, true)).status).toBe("executed");
    expect(await hits()).toEqual(["more", "otsi", "del"]);
  }, 60_000);
});

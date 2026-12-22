import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CdpBrowserEngine, findFirstAvailableBrowser } from "../src/main/browser/cdpEngine";
import { isConsentLabel, matchFormField } from "../src/main/browser/pageForm";
import { NativeOsEngine } from "../src/main/os/engine";

const PAGE = `<!doctype html><meta charset="utf-8"><title>Заявка</title>
<form onsubmit="window.sent=true;return false">
  <label>Имя * <input name="n" required value="старое"></label>
  <label for="ph">Телефон</label><input id="ph" oninput="this.value=this.value.replace(/^(\\d{3})(\\d+)$/,'($1) $2')">
  <label>Дата рождения <input type="date" name="d"></label>
  <label>Сумма <input type="number" step="0.01" name="s"></label>
  <label>Страна <select name="c"><option value="">Выберите</option><option value="LV">Латвия</option><option value="UA">Украина</option></select></label>
  <fieldset><legend>Доставка</legend><label><input type="radio" name="r" value="1">Курьер</label><label><input type="radio" name="r" value="2">Самовывоз</label></fieldset>
  <label><input type="checkbox" name="news">Получать новости</label>
  <label><input type="checkbox" name="ok" required>Согласен с условиями</label>
  <label>Пароль <input name="x1" value="secret"></label>
  <label>Только чтение <input readonly value="1"></label>
  <label>Короткое <input oninput="this.value=''"></label>
  <div style="height:3000px"></div>
  <label>Комментарий <textarea name="t"></textarea></label>
  <button>Отправить</button>
</form><form onsubmit="return false"><input id="find" type="search"></form><div id="host"></div>
<script>host.attachShadow({mode:'open'}).innerHTML='<label>Город <input id="city"></label>'</script>`;

describe("Form field matching", () => {
  const fields = ["Имя *", "Имя компании", "Email"].map((label, i) => ({ field: i + 1, label, type: "text", value: "", required: false }));
  it("prefers the exact label, accepts a unique part, and refuses to guess", () => {
    expect(matchFormField(fields, "имя").field?.field).toBe(1);
    expect(matchFormField(fields, "компании").field?.field).toBe(2);
    expect(matchFormField(fields, "3").field?.field).toBe(3);
    expect(matchFormField(fields, "им").ambiguous).toHaveLength(2);
    expect(matchFormField(fields, "Адрес")).toEqual({});
  });
  it("recognises agreement ticks", () => {
    expect(isConsentLabel("Согласен с условиями")).toBe(true);
    expect(isConsentLabel("I agree to the Terms")).toBe(true);
    expect(isConsentLabel("Получать новости")).toBe(false);
  });
});

describe.runIf(findFirstAvailableBrowser())("Whole-form filling in a real browser", () => {
  let server: http.Server;
  let browser: CdpBrowserEngine;
  let dir: string;
  beforeAll(async () => {
    server = http.createServer((_q, r) => r.setHeader("content-type", "text/html; charset=utf-8").end(PAGE));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "saydone-form-"));
    browser = new CdpBrowserEngine({ port: 9477, headless: true, userDataDir: dir, actionDelayMs: 0 });
    await browser.navigate(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  }, 30_000);
  afterAll(async () => {
    await browser?.close();
    server?.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it("asks before Enter submits a form, but not before a search", async () => {
    const engine = new NativeOsEngine({ browserEngine: browser });
    const press = (target: string) =>
      engine.dispatch({ id: "e", tool: "browser_type", payload: { target, text: "x", pressEnter: true } });
    const res = await press('[name="n"]');
    expect(res.status).toBe("needs_confirm");
    expect(res.proposedAction?.target).toBe("Отправить");
    expect((await press("#find")).status).toBe("executed");
  }, 30_000);

  it("fills every kind of field, checks the result, and never submits", async () => {
    const engine = new NativeOsEngine({ browserEngine: browser });
    const res = await engine.dispatch({
      id: "f", tool: "browser_form_fill",
      payload: { fields: [
        { field: "Имя", value: "Вячеслав" }, { field: "Телефон", value: "0501234567" },
        { field: "Дата рождения", value: "05.03.1990" }, { field: "Сумма", value: "1 250,50" },
        { field: "Страна", value: "Латвия" }, { field: "Доставка", value: "Самовывоз" },
        { field: "Получать новости", value: "да" }, { field: "Согласен", value: "да" },
        { field: "Пароль", value: "x" }, { field: "Только чтение", value: "2" }, { field: "Короткое", value: "abc" },
        { field: "Комментарий", value: "Строка 1\nСтрока 2" }, { field: "Город", value: "Рига" }, { field: "Нет такого", value: "1" },
      ] },
    });
    expect(res.status, res.error).toBe("executed");
    const out = res.output as Awaited<ReturnType<CdpBrowserEngine["fillForm"]>>;
    expect(out.results.map((r) => [r.field, r.status, r.value])).toEqual([
      ["Имя", "filled", "Вячеслав"], ["Телефон", "filled", "(050) 1234567"], ["Дата рождения", "filled", "1990-03-05"],
      ["Сумма", "filled", "1250.50"], ["Страна", "filled", "Латвия"], ["Доставка", "filled", "Самовывоз"],
      ["Получать новости", "filled", "yes"], ["Согласен", "needs_user", undefined], ["Пароль", "protected", undefined],
      ["Только чтение", "read_only", undefined], ["Короткое", "not_accepted", ""],
      ["Комментарий", "filled", "Строка 1\nСтрока 2"], ["Город", "filled", "Рига"], ["Нет такого", "not_found", undefined],
    ]);
    expect(out.stillEmptyRequired).toEqual(["Согласен с условиями"]);
    const { fields } = await browser.readForm();
    expect(JSON.stringify(fields)).not.toContain("secret");
    const sent = await browser.send<{ result: { value?: boolean } }>("Runtime.evaluate", { expression: "window.sent === true" });
    expect(sent.result.value).toBe(false);
  }, 30_000);
});

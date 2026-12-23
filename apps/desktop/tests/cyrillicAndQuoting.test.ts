import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { checkSensitiveUrl, isPasswordFieldDescriptor } from "../src/main/browser/cdpEngine";
import { checkSensitiveMemoryContent } from "../src/main/memory/localMemory";
import { evaluateBrowserTargetRisk } from "../src/main/os/confirmGuard";
import { NativeOsEngine } from "../src/main/os/engine";
import { checkSensitiveSurface } from "../src/main/os/sensitiveSurface";
import { quoteAppleScript, quotePowerShell } from "../src/main/os/shellQuote";

const surface = (windowTitle: string) => checkSensitiveSurface({ appName: "Chrome", windowTitle }).blocked;
const confirms = (label: string) => evaluateBrowserTargetRisk({ tag: "button", label })?.requiresConfirm ?? false;

describe("Guards understand Russian and Ukrainian", () => {
  it.each([
    "Оплата картой", "Номер карты", "Введите пароль", "Вход в аккаунт", "Вход в личный кабинет",
    "Код подтверждения", "Одноразовый код", "Интернет-банк", "Банковский счёт", "Сбербанк Онлайн",
    "Т-Банк", "ВТБ", "Беларусбанк", "ПриватБанк", "Введіть пароль", "Код підтвердження", "Номер картки",
  ])("blocks the window %s", (title) => expect(surface(title)).toBe(true));

  it.each(["Рецепт борща", "Блокнот", "Отчёт за март.docx", "Банка варенья", "Карта города", "Погода"])(
    "allows the window %s", (title) => expect(surface(title)).toBe(false));

  it.each([
    "Отправить", "Оплатить 500 ₽", "Заказать", "Подтвердить", "Удаление аккаунта", "Оформить заказ",
    "Відправити", "Стерти", "Придбати", "Підписати", "Подписать", "Надіслати", "Видалити", "Сплатити", "Підтвердити", "Confirm",
  ])("asks before pressing %s", (label) => expect(confirms(label)).toBe(true));

  it.each(["Далее", "Показать ещё", "Настройки", "Search"])(
    "presses %s without asking", (label) => expect(confirms(label)).toBe(false));

  it("protects bank sites, password fields and private notes", () => {
    for (const host of ["online.sberbank.ru", "www.tbank.ru", "ibank.belarusbank.by", "next.privatbank.ua"]) {
      expect(checkSensitiveUrl(`https://${host}/`).blocked, host).toBe(true);
    }
    expect(isPasswordFieldDescriptor({ label: "Номер картки" })).toBe(true);
    expect(isPasswordFieldDescriptor({ label: "Город" })).toBe(false);
    expect(checkSensitiveMemoryContent("Диагноз: грипп").sensitive).toBe(true);
    expect(checkSensitiveMemoryContent("Люблю рецепт борща").sensitive).toBe(false);
  });
});

describe("Native field checks", () => {
  it("treats a Russian password field as sensitive but not Shipping", () => {
    expect(isPasswordFieldDescriptor({ label: "Пароль" })).toBe(true);
    for (const label of ["Код безпеки", "Термін дії", "Номер картки"]) expect(isPasswordFieldDescriptor({ label })).toBe(true);
    expect(isPasswordFieldDescriptor({ label: "Shipping address" })).toBe(false);
  });
  it("refuses to type into a field called Пароль", async () => {
    const win = { id: "1", title: "Notes", appName: "Notes", pid: 1, bounds: { x: 0, y: 0, width: 9, height: 9 }, scaleFactor: 1, focused: true };
    const typeText = vi.fn();
    const engine = new NativeOsEngine({
      platform: "linux",
      nativeUiAdapter: { isAvailable: async () => ({ available: true }), getActiveWindow: async () => win, typeText } as never,
    });
    const res = await engine.dispatch({ id: "2", tool: "native_type", payload: { name: "Пароль", text: "x" } });
    expect(res.error).toMatch(/password or sensitive field/);
    expect(typeText).not.toHaveBeenCalled();
  });
});

describe("Text never becomes a command", () => {
  it("doubles every quote PowerShell recognises", () => {
    expect(quotePowerShell("it's ‘a’ ‚b‛")).toBe("'it''s ‘‘a’’ ‚‚b‛‛'");
  });

  it("escapes backslashes before quotes in AppleScript", () => {
    expect(quoteAppleScript('a\\" & (do shell script "id")')).toBe('"a\\\\\\" & (do shell script \\"id\\")"');
  });

  it("quotes text from the model on Windows", async () => {
    const evil = "x’); Write-Output INJECTED; (‘y";
    const run = vi.fn().mockResolvedValue({ stdout: "", stderr: "" });
    const win = new NativeOsEngine({ platform: "win32", execCommand: run });
    const res = await win.dispatch({ id: "1", tool: "clipboard_write", payload: { text: evil } });
    expect(res.status).toBe("executed");
    expect(run.mock.calls.at(-1)?.[1].at(-1)).toBe(`Set-Clipboard -Value ${quotePowerShell(evil)}`);
  });

  const pwsh = process.env.SAYDONE_TEST_PWSH ?? (process.platform === "win32" ? "powershell.exe" : "");
  it.runIf(pwsh)("round-trips through real PowerShell", () => {
    for (const text of ["It’s done", "x’); Write-Output INJECTED; (‘y", "a'b"]) {
      const script = `$t = ${quotePowerShell(text)}; [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))`;
      const encoded = Buffer.from(script, "utf16le").toString("base64");
      const out = execFileSync(pwsh, ["-NoProfile", "-EncodedCommand", encoded], { encoding: "utf8" });
      expect(Buffer.from(out.trim(), "base64").toString("utf8")).toBe(text);
    }
  }, 30_000);
});

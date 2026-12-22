import { describe, expect, it } from "vitest";
import { parseSpokenConfirm, spokenConfirmQuestion } from "../src/main/control/spokenConfirm";

describe("Spoken answers to a confirmation", () => {
  it.each(["Да.", "да, отправляй!", "Ага", "Ну давай", "Отправляй, пожалуйста", "так, надсилай", "Добре", "Yes.", "Yeah, send it", "OK", "go ahead"])(
    "approves %s",
    (text) => expect(parseSpokenConfirm(text, false)).toBe("yes"),
  );

  it.each(["Нет.", "нет, не отправляй", "Не надо", "Стоп!", "Отмена", "Подожди", "Ні", "Зачекай", "No", "Don't send it", "don’t", "Cancel that", "wait"])(
    "refuses %s",
    (text) => expect(parseSpokenConfirm(text, false)).toBe("no"),
  );

  it.each(["", "да нет", "да, но поменяй тему", "да не надо", "дай подумать", "Данила", "никому не говори, да", "так не пойдёт", "yes but not now", "okay so what is it", "отправь Алексу отчёт", "не знаю... да"])(
    "never approves %s",
    (text) => expect(parseSpokenConfirm(text, false)).not.toBe("yes"),
  );

  it("needs a word that names the action for payments", () => {
    for (const weak of ["да", "ок", "yes", "так", "sure"]) expect(parseSpokenConfirm(weak, true)).toBe("unclear");
    for (const clear of ["подтверждаю", "да, оплачивай", "підтверджую", "confirm", "yes, pay it"]) {
      expect(parseSpokenConfirm(clear, true)).toBe("yes");
    }
    expect(parseSpokenConfirm("нет", true)).toBe("no");
  });

  it("asks in the language of the command", () => {
    expect(spokenConfirmQuestion("отправь отчёт", "Alex", false)).toMatch(/Да или нет/);
    expect(spokenConfirmQuestion("надішли звіт", "Alex", true)).toMatch(/підтверджую/);
    expect(spokenConfirmQuestion("send it", "Alex", false)).toMatch(/Yes or no/);
  });
});

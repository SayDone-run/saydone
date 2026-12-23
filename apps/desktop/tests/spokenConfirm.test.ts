import { describe, expect, it } from "vitest";
import { parseSpokenConfirm, spokenConfirmQuestion } from "../src/main/control/spokenConfirm";

describe("Spoken answers to a confirmation", () => {
  it.each(["Да.", "да, отправляй!", "Ага", "Ну давай", "Отправляй, пожалуйста", "так, надсилай", "Добре", "Yes.", "Yeah, send it", "OK", "go ahead",
    "Да, хорошо", "Окей", "Да, можно отправлять", "Можно", "Да, отправь ей", "Всё верно, отправляй", "Да, всё правильно", "Супер, отправляй", "Да, да, да", "Looks good, send it", "Ja, senden", "Oui", "Sí, envíalo"])(
    "approves %s",
    (text) => expect(parseSpokenConfirm(text, false)).toBe("yes"),
  );

  it.each(["Нет.", "нет, не отправляй", "Не надо", "Стоп!", "Отмена", "Подожди", "Ні", "Зачекай", "No", "Don't send it", "don’t", "Cancel that", "wait"])(
    "refuses %s",
    (text) => expect(parseSpokenConfirm(text, false)).toBe("no"),
  );

  it.each(["", "да нет", "да, но поменяй тему", "да не надо", "дай подумать", "Данила", "никому не говори, да", "так не пойдёт", "yes but not now", "okay so what is it", "отправь Алексу отчёт", "не знаю... да",
    "да, отправь завтра", "можно не отправлять", "да, отправь Андрею", "всё", "ему", "хорошо бы сначала проверить", "можно вопрос"])(
    "never approves %s",
    (text) => expect(parseSpokenConfirm(text, false)).not.toBe("yes"),
  );

  it("accepts the name of the person it is about, and nobody else's", () => {
    expect(parseSpokenConfirm("Отправляй маме", false, ["мама"])).toBe("yes");
    expect(parseSpokenConfirm("Да, отправь Андрею", false, ["Андрей"])).toBe("yes");
    expect(parseSpokenConfirm("Да, отправь Андрею", false, ["мама"])).toBe("unclear");
    expect(parseSpokenConfirm("Отправь Марине", false, ["Мария"])).toBe("unclear");
    expect(parseSpokenConfirm("Отправляй маме Андрея", false, ["мама"])).toBe("unclear");
    expect(parseSpokenConfirm("мама", false, ["мама"])).toBe("unclear");
    expect(parseSpokenConfirm("да, можно", true)).toBe("unclear");
  });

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

import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, normalizeSiteUrl } from "../src/parser.js";
import {
  isBlockedUrl,
  checkBlockedUrl,
  classifySensitiveFieldDescriptor,
  requiresConfirmationDescriptor,
} from "../src/safety.js";

test("parser: Russian and English scroll commands", () => {
  assert.deepEqual(parseCommand("вниз"), { type: "scroll", direction: "down" });
  assert.deepEqual(parseCommand("Прокрути вниз!"), { type: "scroll", direction: "down" });
  assert.deepEqual(parseCommand("scroll down"), { type: "scroll", direction: "down" });
  assert.deepEqual(parseCommand("прокрути вверх"), { type: "scroll", direction: "up" });
  assert.deepEqual(parseCommand("scroll up"), { type: "scroll", direction: "up" });
  assert.deepEqual(parseCommand("в начало"), { type: "scroll", direction: "top" });
  assert.deepEqual(parseCommand("scroll to top"), { type: "scroll", direction: "top" });
  assert.deepEqual(parseCommand("в самый низ"), { type: "scroll", direction: "bottom" });
  assert.deepEqual(parseCommand("go to bottom"), { type: "scroll", direction: "bottom" });
});

test("parser: tap / click commands (RU & EN)", () => {
  assert.deepEqual(parseCommand("нажми Подробнее"), { type: "tap", target: "Подробнее" });
  assert.deepEqual(parseCommand("нажми на кнопку «Отправить»"), { type: "tap", target: "Отправить" });
  assert.deepEqual(parseCommand("tap Learn more"), { type: "tap", target: "Learn more" });
  assert.deepEqual(parseCommand("click the Settings button"), { type: "tap", target: "Settings" });
  assert.deepEqual(parseCommand("открой меню"), { type: "tap", target: "меню" });
});

test("parser: type / fill commands (RU & EN)", () => {
  assert.deepEqual(parseCommand("введи Привет в поле Имя"), {
    type: "type",
    text: "Привет",
    field: "Имя",
  });
  assert.deepEqual(parseCommand("напиши «Тест» в Комментарий"), {
    type: "type",
    text: "Тест",
    field: "Комментарий",
  });
  assert.deepEqual(parseCommand("в поле Город введи Рига"), {
    type: "type",
    field: "Город",
    text: "Рига",
  });
  assert.deepEqual(parseCommand("type Hello World into Comment"), {
    type: "type",
    text: "Hello World",
    field: "Comment",
  });
  assert.deepEqual(parseCommand("fill Name with Alex"), {
    type: "type",
    field: "Name",
    text: "Alex",
  });
});

test("parser: open, search, back, read, stop", () => {
  assert.equal(parseCommand("открой wikipedia.org").type, "open");
  assert.equal(parseCommand("открой wikipedia.org").url, "https://wikipedia.org");
  assert.equal(parseCommand("open example.com/docs").url, "https://example.com/docs");
  assert.equal(parseCommand("открой википедию").url, "https://ru.wikipedia.org");
  assert.equal(normalizeSiteUrl("https://habr.com"), "https://habr.com/");

  assert.deepEqual(parseCommand("найди погода завтра"), { type: "search", query: "погода завтра" });
  assert.deepEqual(parseCommand("search for coffee shops"), { type: "search", query: "coffee shops" });

  assert.deepEqual(parseCommand("назад"), { type: "back" });
  assert.deepEqual(parseCommand("go back"), { type: "back" });

  assert.deepEqual(parseCommand("прочитай страницу"), { type: "read" });
  assert.deepEqual(parseCommand("read aloud"), { type: "read" });

  assert.deepEqual(parseCommand("стоп"), { type: "stop" });
  assert.deepEqual(parseCommand("stop"), { type: "stop" });
});

test("safety: blocks banking, crypto wallets, payments, password managers", () => {
  const blockedUrls = [
    "https://www.swedbank.lv/private",
    "https://app.revolut.com/home",
    "https://online.privat24.ua/",
    "https://app.metamask.io/",
    "https://www.coinbase.com/trade",
    "https://www.paypal.com/myaccount",
    "https://checkout.stripe.com/c/pay/cs_test",
    "https://pay.google.com/gp/w/home",
    "https://my.1password.com/vaults",
    "https://vault.bitwarden.com/",
    "https://proton.me/pass",
    "https://wallet.example.org/",
    "https://shop.example.org/checkout",
    "chrome://extensions",
  ];
  for (const url of blockedUrls) {
    assert.equal(isBlockedUrl(url), true, `Expected blocked: ${url}`);
  }

  const allowedUrls = [
    "https://en.wikipedia.org/wiki/Voice_user_interface",
    "https://habr.com/ru/articles/",
    "https://example.com/article",
    "http://127.0.0.1:4321/test.html",
    "http://localhost:3000/",
  ];
  for (const url of allowedUrls) {
    const res = checkBlockedUrl(url);
    assert.equal(res.blocked, false, `Expected allowed: ${url} (got ${res.reason})`);
  }
});

test("safety: blocks password, OTP/2FA, and payment card fields", () => {
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "password" }), {
    sensitive: true,
    reason: "password",
  });
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "text", autocomplete: "one-time-code" }), {
    sensitive: true,
    reason: "otp",
  });
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "text", autocomplete: "cc-number" }), {
    sensitive: true,
    reason: "card",
  });
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "text", labelText: "Пароль аккаунта" }), {
    sensitive: true,
    reason: "password",
  });
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "text", placeholder: "Код из СМС" }), {
    sensitive: true,
    reason: "otp",
  });
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "text", name: "card_number" }), {
    sensitive: true,
    reason: "card",
  });
  assert.deepEqual(classifySensitiveFieldDescriptor({ type: "text", placeholder: "CVV" }), {
    sensitive: true,
    reason: "card",
  });

  // Safe normal fields
  assert.equal(
    classifySensitiveFieldDescriptor({ type: "text", labelText: "Имя", name: "first_name" }).sensitive,
    false,
  );
  assert.equal(
    classifySensitiveFieldDescriptor({ type: "search", placeholder: "Поиск по сайту" }).sensitive,
    false,
  );
});

test("safety: requires tap confirmation for submit, send, post, purchase, delete", () => {
  assert.equal(requiresConfirmationDescriptor({ tagName: "button", type: "submit", text: "Go" }).required, true);
  assert.equal(requiresConfirmationDescriptor({ tagName: "button", type: "button", text: "Отправить" }).required, true);
  assert.equal(requiresConfirmationDescriptor({ tagName: "button", type: "button", text: "Опубликовать" }).required, true);
  assert.equal(requiresConfirmationDescriptor({ tagName: "button", type: "button", text: "Buy now" }).required, true);
  assert.equal(requiresConfirmationDescriptor({ tagName: "button", type: "button", text: "Удалить аккаунт" }).required, true);

  // Safe navigation / non-destructive buttons
  assert.equal(requiresConfirmationDescriptor({ tagName: "a", text: "Подробнее" }).required, false);
  assert.equal(requiresConfirmationDescriptor({ tagName: "button", type: "button", text: "Learn more" }).required, false);
});

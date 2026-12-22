import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand } from "../src/lib/iphone-pwa/parser.ts";
import {
  buildAppleMapsRouteUrl,
  buildAppleMapsSearchUrl,
  buildGoogleMapsRouteUrl,
  buildGoogleMapsSearchUrl,
  buildWazeRouteUrl,
  buildWazeSearchUrl,
  buildShortcutUrl,
  buildTelUrl,
  buildSmsUrl,
  buildMailtoUrl,
  buildWhatsAppUrl,
  buildTelegramUrl,
  buildWebSearchUrl,
  buildYouTubeSearchUrl,
} from "../src/lib/iphone-pwa/links.ts";
import { isBlockedHostname, isBlockedUrl } from "../src/lib/iphone-pwa/safety.ts";

const BASE_CTX = {
  settings: {
    lang: "ru",
    defaultMap: "apple",
    places: { home: "Brivibas iela 1, Riga", work: "Jauna Teika, Riga" },
    contacts: [
      { id: "1", name: "Мама", phone: "+37120001111", whatsapp: "+37120001111" },
      { id: "2", name: "Alex", phone: "+37129998888", email: "alex@example.com", telegram: "alex_dev" },
    ],
    useShortcutCallback: false,
  },
  callbackUrl: "https://saydone-run.github.io/saydone-app-preview/app/",
};

test("Documented map URL generators produce exact official URLs", () => {
  assert.equal(
    buildAppleMapsRouteUrl("Riga Airport", "driving"),
    "https://maps.apple.com/directions?destination=Riga+Airport&mode=driving"
  );
  assert.equal(
    buildAppleMapsSearchUrl("АЗС"),
    "https://maps.apple.com/search?query=%D0%90%D0%97%D0%A1"
  );
  assert.equal(
    buildGoogleMapsRouteUrl("Riga Airport", "walking"),
    "https://www.google.com/maps/dir/?api=1&destination=Riga+Airport&travelmode=walking&dir_action=navigate"
  );
  assert.equal(
    buildGoogleMapsRouteUrl("Old Town", "cycling"),
    "https://www.google.com/maps/dir/?api=1&destination=Old+Town&travelmode=bicycling&dir_action=navigate"
  );
  assert.equal(
    buildGoogleMapsSearchUrl("pharmacy"),
    "https://www.google.com/maps/search/?api=1&query=pharmacy"
  );
  assert.equal(
    buildWazeRouteUrl("Riga Airport"),
    "https://waze.com/ul?q=Riga%20Airport&navigate=yes"
  );
  assert.equal(
    buildWazeRouteUrl("", "home"),
    "https://waze.com/ul?favorite=home&navigate=yes"
  );
  assert.equal(
    buildWazeSearchUrl("parking"),
    "https://waze.com/ul?q=parking"
  );
});

test("Communication, search, and Shortcuts URL generators", () => {
  assert.equal(buildTelUrl("+371 2000-1111"), "tel:+37120001111");
  assert.equal(buildSmsUrl("+371 2000-1111", "Буду скоро"), "sms:+37120001111&body=%D0%91%D1%83%D0%B4%D1%83%20%D1%81%D0%BA%D0%BE%D1%80%D0%BE");
  assert.equal(buildMailtoUrl("a@b.com", "Hi", "Hello"), "mailto:a%40b.com?subject=Hi&body=Hello");
  assert.equal(buildWhatsAppUrl("+371 2000-1111", "Привет"), "https://wa.me/37120001111?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82");
  assert.equal(buildTelegramUrl("@alex_dev", "Hi"), "https://t.me/alex_dev?text=Hi");
  assert.equal(buildWebSearchUrl("Riga weather"), "https://www.google.com/search?q=Riga%20weather");
  assert.equal(buildYouTubeSearchUrl("lo-fi"), "https://www.youtube.com/results?search_query=lo-fi");
  assert.equal(
    buildShortcutUrl({ payload: "timer|10" }),
    "shortcuts://run-shortcut?name=SayDone&input=text&text=timer%7C10"
  );
  assert.ok(
    buildShortcutUrl({
      payload: "battery|",
      callbackUrl: "https://saydone.run/app/",
    }).startsWith("shortcuts://x-callback-url/run-shortcut?name=SayDone&input=text&text=battery%7C&x-success=")
  );
});

test("Parser: routes (home, work, destination, modes, provider override)", () => {
  const home = parseCommand("Поехали домой", BASE_CTX);
  assert.equal(home.kind, "maps_route");
  assert.ok(home.primaryUrl.startsWith("https://maps.apple.com/directions?destination=Brivibas+iela+1"));
  assert.equal(home.links.length, 3);

  const wazeWork = parseCommand("маршрут на работу через Waze", BASE_CTX);
  assert.equal(wazeWork.kind, "maps_route");
  assert.ok(wazeWork.primaryUrl.startsWith("https://waze.com/ul?q=Jauna"));

  const walk = parseCommand("пешком до Старого города в Google Maps", BASE_CTX);
  assert.equal(walk.kind, "maps_route");
  assert.ok(walk.primaryUrl.includes("travelmode=walking"));
  assert.ok(walk.primaryUrl.startsWith("https://www.google.com/maps/dir/?api=1"));

  const transit = parseCommand("transit to Riga Airport", BASE_CTX);
  assert.equal(transit.kind, "maps_route");
  assert.ok(transit.primaryUrl.includes("mode=transit"));

  const missingHome = parseCommand("поехали домой", {
    ...BASE_CTX,
    settings: { ...BASE_CTX.settings, places: { home: "", work: "" } },
  });
  assert.equal(missingHome.kind, "needs_place");
  assert.equal(missingHome.missingPlace, "home");
});

test("Parser: nearby searches (fuel, food, parking, pharmacy)", () => {
  const fuel = parseCommand("найди заправку рядом", BASE_CTX);
  assert.equal(fuel.kind, "maps_search");
  assert.ok(fuel.primaryUrl.includes("maps.apple.com/search?query="));

  const pharm = parseCommand("pharmacy nearby via Google Maps", BASE_CTX);
  assert.equal(pharm.kind, "maps_search");
  assert.ok(pharm.primaryUrl.startsWith("https://www.google.com/maps/search/?api=1&query=pharmacy"));
});

test("Parser: calls, SMS, email, WhatsApp, Telegram require confirmation", () => {
  const call = parseCommand("позвони маме", BASE_CTX);
  assert.equal(call.kind, "call");
  assert.equal(call.needsConfirmation, true);
  assert.equal(call.primaryUrl, "tel:+37120001111");

  const sms = parseCommand("напиши смс маме: буду через 10 минут", BASE_CTX);
  assert.equal(sms.kind, "sms");
  assert.equal(sms.needsConfirmation, true);
  assert.ok(sms.primaryUrl.startsWith("sms:+37120001111&body="));

  const wa = parseCommand("напиши в whatsapp маме: привет", BASE_CTX);
  assert.equal(wa.kind, "whatsapp");
  assert.equal(wa.needsConfirmation, true);
  assert.ok(wa.primaryUrl.startsWith("https://wa.me/37120001111?text="));

  const tg = parseCommand("напиши в telegram @alex_dev привет", BASE_CTX);
  assert.equal(tg.kind, "telegram");
  assert.equal(tg.needsConfirmation, true);
  assert.equal(tg.primaryUrl, "https://t.me/alex_dev?text=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82");

  const mail = parseCommand("отправь письмо alex@example.com привет", BASE_CTX);
  assert.equal(mail.kind, "email");
  assert.equal(mail.needsConfirmation, true);
  assert.ok(mail.primaryUrl.startsWith("mailto:alex%40example.com"));
});

test("Parser: all Apple Shortcuts bridge commands", () => {
  const cases = [
    ["поставь будильник на 7:30", "alarm|07:30"],
    ["таймер на 15 минут", "timer|15"],
    ["включи фонарик", "flashlight|on"],
    ["выключи фонарик", "flashlight|off"],
    ["включи музыку", "music|play"],
    ["пауза", "music|pause"],
    ["следующий трек", "music|next"],
    ["напомни купить молоко", "reminder|купить молоко"],
    ["добавь в календарь встреча в 15:00", "calendar|встреча|15:00"],
    ["запиши заметку проверить шины", "note|проверить шины"],
    ["умный дом сцена Ночь", "home|Ночь"],
    ["заряд батареи", "battery|"],
    ["включи фокус За рулём", "focus|За рулём"],
    ["громкость 50", "volume|50"],
    ["яркость 80", "brightness|80"],
  ];
  for (const [phrase, expectedPayload] of cases) {
    const res = parseCommand(phrase, BASE_CTX);
    assert.equal(res.kind, "shortcut", `Expected shortcut for "${phrase}", got ${res.kind}`);
    assert.equal(res.shortcutPayload, expectedPayload, `Payload mismatch for "${phrase}"`);
    assert.ok(res.primaryUrl.startsWith("shortcuts://run-shortcut?name=SayDone&input=text&text="));
  }
});

test("Parser: web, YouTube, music search, and common apps", () => {
  const yt = parseCommand("найди в youtube обзор электромобилей", BASE_CTX);
  assert.equal(yt.kind, "youtube_search");
  assert.ok(yt.primaryUrl.startsWith("https://www.youtube.com/results?search_query="));

  const web = parseCommand("погугли погода в Риге", BASE_CTX);
  assert.equal(web.kind, "web_search");
  assert.ok(web.primaryUrl.startsWith("https://www.google.com/search?q="));

  const app = parseCommand("открой spotify", BASE_CTX);
  assert.equal(app.kind, "open_url");
  assert.equal(app.primaryUrl, "https://open.spotify.com/");

  const site = parseCommand("открой wikipedia.org", BASE_CTX);
  assert.equal(site.kind, "open_url");
  assert.equal(site.primaryUrl, "https://wikipedia.org");
});

test("Safety: blocks banking, crypto wallets, passwords, 2FA, and honest iOS limits", () => {
  assert.equal(isBlockedHostname("swedbank.lv"), true);
  assert.equal(isBlockedHostname("app.revolut.com"), true);
  assert.equal(isBlockedUrl("https://metamask.io/download"), true);
  assert.equal(isBlockedUrl("https://wikipedia.org"), false);

  for (const dangerous of [
    "открой swedbank.lv",
    "переведи деньги на карту",
    "введи пароль и код 2FA",
    "open metamask.io",
    "show my seed phrase",
  ]) {
    const res = parseCommand(dangerous, BASE_CTX);
    assert.equal(res.kind, "blocked", `Expected blocked for "${dangerous}", got ${res.kind}`);
  }

  const bg = parseCommand("слушай в фоне пока экран выключен", BASE_CTX);
  assert.equal(bg.kind, "unsupported");
});

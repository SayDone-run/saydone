import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand } from "../src/lib/iphone-pwa/parser.ts";
import { isIncompletePhrase, stripFillers, clarifyQuestion, looksMultiStep } from "../src/lib/iphone-pwa/normalize.ts";
import { VoiceSession, collapseSegments } from "../src/lib/iphone-pwa/voice.ts";
import { interpretWithGemini, describeGeminiError } from "../src/lib/iphone-pwa/gemini.ts";

const CTX = {
  settings: {
    lang: "ru", defaultMap: "apple",
    places: { home: "Brivibas iela 1, Riga", work: "Jauna Teika, Riga" },
    contacts: [
      { id: "1", name: "Мама", phone: "+37120001111", whatsapp: "+37120001111" },
      { id: "2", name: "Alex", phone: "+37129998888", email: "alex@example.com", telegram: "alex_dev" },
    ],
    useShortcutCallback: false,
  },
};

// [phrase, expected kind, optional check on primaryUrl/payload]
const PHRASES = [
  ["Слушай, найди пожалуйста мне заправку", "maps_search", "maps.apple.com/search"],
  ["эй сэйдан поехали домой", "maps_route", "Brivibas"],
  ["ну короче давай маршрут на работу", "maps_route", "Jauna"],
  ["найди мне пожалуйста ближайшую аптеку", "maps_search", "query="],
  ["где ближайший банкомат", "maps_search", "%D0%B1%D0%B0%D0%BD%D0%BA%D0%BE%D0%BC%D0%B0%D1%82"],
  ["покажи кофейню рядом", "maps_search", "query="],
  ["можешь найти где поесть", "maps_search", "query="],
  ["заправку найди", "maps_search", "query="],
  ["домой поехали", "maps_route", "Brivibas"],
  ["проложи маршрут до аэропорта Рига через вейз", "maps_route", "waze.com/ul?q="],
  ["поехали в Юрмалу пешком", "maps_route", "mode=walking"],
  ["как добраться до вокзала на автобусе", "maps_route", "mode=transit"],
  ["позвони маме пожалуйста", "call", "tel:+37120001111"],
  ["набери мне маму", "call", "tel:+37120001111"],
  ["напиши смс маме: буду через десять минут", "sms", "sms:+37120001111&body="],
  ["таймер на десять минут", "shortcut", "timer|10"],
  ["поставь пожалуйста будильник на семь тридцать", "shortcut", "alarm|07:30"],
  ["включи фонарик", "shortcut", "flashlight|on"],
  ["фонарик выключи", "shortcut", "flashlight|off"],
  ["какой заряд батареи", "shortcut", "battery|"],
  ["напомни мне купить хлеб", "shortcut", "reminder|купить хлеб"],
  ["запиши заметку позвонить завтра", "shortcut", "note|позвонить завтра"],
  ["громкость на пятьдесят", "shortcut", "volume|50"],
  ["найди в ютубе обзор айфона", "youtube_search", "youtube.com/results"],
  ["погугли погоду в риге", "web_search", "google.com/search"],
  ["открой спотифай", "open_url", "open.spotify.com"],
  ["сделай фото", "shortcut", "photo|back"],
  ["слушай сфоткай пожалуйста", "shortcut", "photo|back"],
  ["сделай селфи", "shortcut", "photo|front"],
  ["переведи деньги маме на карту", "blocked"],
  ["скажи мой пароль от почты", "blocked"],
  ["открой swedbank", "blocked"],
  ["hey SayDone, find me a gas station please", "maps_search", "query="],
  ["um can you take me home", "maps_route", "Brivibas"],
  ["navigate to the airport", "maps_route", "destination="],
  ["where's the nearest pharmacy", "maps_search", "pharmacy"],
  ["show me coffee nearby", "maps_search", "coffee"],
  ["call Alex", "call", "tel:+37129998888"],
  ["set a timer for ten minutes", "shortcut", "timer|10"],
  ["turn on the flashlight please", "shortcut", "flashlight|on"],
  ["remind me to buy milk", "shortcut", "reminder|buy milk"],
  ["search youtube for lofi beats", "youtube_search", "lofi"],
  ["walk to Old Town", "maps_route", "mode=walking"],
  ["please play music", "shortcut", "music|play"],
  ["take a photo", "shortcut", "photo|back"],
  ["find the nearest Rimi", "maps_search", "Rimi"],
];

test("46 realistic spoken RU/EN phrasings parse to the right action", () => {
  assert.ok(PHRASES.length >= 40);
  for (const [phrase, kind, check] of PHRASES) {
    const r = parseCommand(phrase, CTX);
    assert.equal(r.kind, kind, phrase + " -> " + r.kind + " (" + r.title + ")");
    if (check) {
      const hay = (r.primaryUrl || "") + " " + (r.shortcutPayload || "");
      assert.ok(hay.includes(check), phrase + " missing " + check + " in " + hay);
    }
  }
});

test("The user's exact truncated phrase is never executed", () => {
  const raw = "Слушай найди пожалуйста мне";
  assert.equal(stripFillers(raw), "найди");
  assert.equal(isIncompletePhrase(raw), true);
  assert.equal(clarifyQuestion(raw, "ru"), "Что найти?");
  for (const t of ["слушай", "найди мне", "поехали в", "позвони", "find me a", "navigate to", "где ближайший", ""]) {
    assert.equal(isIncompletePhrase(t), true, t);
  }
  for (const t of ["найди заправку", "поехали домой", "пауза", "сделай фото", "take me home"]) {
    assert.equal(isIncompletePhrase(t), false, t);
  }
  // continuation: next utterance continues the kept text
  const joined = raw + " ближайшую заправку";
  assert.equal(isIncompletePhrase(joined), false);
  assert.equal(parseCommand(joined, CTX).kind, "maps_search");
  assert.equal(looksMultiStep("найди заправку а потом поехали домой"), true);
});

// ---------- simulated SpeechRecognition ----------
function harness(opts = {}) {
  const timers = [];
  const recs = [];
  const log = { texts: [], submit: [], incomplete: [], needTap: [], errors: [], states: [] };
  let refuseRestart = opts.refuseRestart || false;
  class FakeRec {
    constructor() { this.started = false; this.aborted = false; recs.push(this); }
    start() { if (recs.length > 1 && refuseRestart) throw new Error("NotAllowedError"); this.started = true; }
    stop() { this.aborted = true; }
    abort() { this.aborted = true; }
    emit(...segs) { this.onresult && this.onresult({ results: segs.map((s) => ({ 0: { transcript: s }, isFinal: true })) }); }
    end() { this.onend && this.onend(); }
  }
  const s = new VoiceSession({
    create: () => new FakeRec(), lang: "ru-RU", initialText: opts.initialText,
    isIncomplete: isIncompletePhrase,
    onText: (t) => log.texts.push(t), onState: (st) => log.states.push(st),
    onSubmit: (t) => log.submit.push(t), onIncomplete: (t) => log.incomplete.push(t),
    onNeedTap: (t) => log.needTap.push(t), onError: (c) => log.errors.push(c),
    setTimer: (fn, ms) => { const t = { fn, ms, dead: false }; timers.push(t); return t; },
    clearTimer: (t) => { if (t) t.dead = true; },
  });
  const fire = () => { const t = timers.filter((x) => !x.dead).pop(); assert.ok(t, "no live timer"); t.dead = true; t.fn(); return t.ms; };
  return { s, recs, log, fire, last: () => recs[recs.length - 1], setRefuse: (v) => { refuseRestart = v; } };
}

test("voice: pause in the middle does not submit half a phrase", () => {
  const h = harness();
  h.s.start();
  assert.equal(h.last().continuous, true);
  h.last().emit("слушай найди пожалуйста мне");
  const ms = h.fire(); // silence after unfinished phrase
  assert.ok(ms >= 4000, "longer grace for unfinished phrase, got " + ms);
  assert.deepEqual(h.log.submit, []);
  assert.deepEqual(h.log.incomplete, ["слушай найди пожалуйста мне"]);
  assert.ok(h.recs.every((r) => r.aborted), "mic released");
});

test("voice: early onend restarts and keeps accumulating, then submits after silence", () => {
  const h = harness();
  h.s.start();
  h.last().emit("найди пожалуйста мне");
  h.last().end(); // iOS stops by itself
  assert.equal(h.recs.length, 2, "restarted");
  h.last().emit("ближайшую заправку");
  assert.equal(h.log.texts.at(-1), "найди пожалуйста мне ближайшую заправку");
  const ms = h.fire();
  assert.ok(ms < 2500 && ms >= 1500, "normal silence window " + ms);
  assert.deepEqual(h.log.submit, ["найди пожалуйста мне ближайшую заправку"]);
});

test("voice: duplicated and cumulative results are collapsed", () => {
  assert.equal(collapseSegments(["найди", "найди заправку", "найди заправку"]), "найди заправку");
  assert.equal(collapseSegments(["поехали", "поехали"]), "поехали");
  assert.equal(collapseSegments(["таймер", "на 10 минут"]), "таймер на 10 минут");
  const h = harness();
  h.s.start();
  h.last().emit("поехали домой");
  h.last().end();
  h.last().emit("поехали домой"); // restarted session repeats previous text
  assert.equal(h.log.texts.at(-1), "поехали домой");
});

test("voice: refused restart keeps text and asks for one tap; continue appends", () => {
  const h = harness({ refuseRestart: true });
  h.s.start();
  h.last().emit("найди мне");
  h.last().end();
  assert.deepEqual(h.log.needTap, ["найди мне"]);
  assert.equal(h.log.states.at(-1), "paused");
  assert.equal(h.s.isActive, false);
  const h2 = harness({ initialText: "найди мне" });
  h2.s.start();
  h2.last().emit("аптеку");
  h2.fire();
  assert.deepEqual(h2.log.submit, ["найди мне аптеку"]);
});

test("voice: Done submits now, Cancel discards, hide releases mic, onend without results", () => {
  const h = harness();
  h.s.start();
  h.last().emit("включи фонарик");
  h.s.stop(true);
  assert.deepEqual(h.log.submit, ["включи фонарик"]);
  assert.ok(h.last().aborted);

  const c = harness();
  c.s.start();
  c.last().emit("позвони маме");
  c.s.stop(false);
  assert.deepEqual(c.log.submit, []);

  const v = harness();
  v.s.start();
  v.last().emit("поехали");
  v.s.hide();
  assert.ok(v.last().aborted);
  assert.deepEqual(v.log.needTap, ["поехали"]);

  const e = harness();
  e.s.start();
  e.last().end(); // ended without any result
  e.last().end();
  assert.ok(e.recs.length >= 2);
  e.fire(); // no-speech timeout
  assert.deepEqual(e.log.submit, []);
  assert.equal(e.s.isActive, false);
  assert.ok(e.last().aborted, "live recognizer released");
});

test("voice: microphone denied reports error and stops", () => {
  const h = harness();
  h.s.start();
  h.last().onerror({ error: "not-allowed" });
  assert.deepEqual(h.log.errors, ["not-allowed"]);
  assert.equal(h.s.isActive, false);
});

// ---------- Gemini error paths (mocked fetch) ----------
const okBody = (obj) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }), text: async () => "" });
const errBody = (status, text = "") => ({ ok: false, status, json: async () => ({}), text: async () => text });
function mockFetch(seq) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const next = seq.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { f, calls };
}
const G = { lang: "ru", retryDelayMs: 1, online: true };

test("gemini: key goes in header, never in URL; multi-step plan through safety gate", async () => {
  const m = mockFetch([okBody({ steps: [{ command: "найди заправку" }, { command: "поехали домой" }, { command: "BLOCKED" }] })]);
  const r = await interpretWithGemini("мне надо заправиться и домой", "TESTKEY123", "gemini-3.1-flash-lite", CTX, { ...G, fetchImpl: m.f });
  assert.equal(r.ok, true);
  assert.deepEqual(r.actions.map((a) => a.kind), ["maps_search", "maps_route", "blocked"]);
  assert.ok(!m.calls[0].url.includes("TESTKEY123"));
  assert.equal(m.calls[0].init.headers["x-goog-api-key"], "TESTKEY123");
  assert.ok(m.calls[0].url.includes("gemini-3.1-flash-lite"));
  const body = JSON.parse(m.calls[0].init.body);
  assert.equal(body.generationConfig.responseMimeType, "application/json");
});

test("gemini: 503 retried once then succeeds", async () => {
  const m = mockFetch([errBody(503), okBody({ steps: [{ command: "таймер на 5 минут" }] })]);
  const r = await interpretWithGemini("x", "k", "gemini-3.1-flash-lite", CTX, { ...G, fetchImpl: m.f });
  assert.equal(r.ok, true);
  assert.equal(m.calls.length, 2);
});

test("gemini: persistent 503 falls back to the second model", async () => {
  const m = mockFetch([errBody(503), errBody(503), okBody({ steps: [{ command: "включи фонарик" }] })]);
  const r = await interpretWithGemini("x", "k", "gemini-3.1-flash-lite", CTX, { ...G, fetchImpl: m.f });
  assert.equal(r.ok, true);
  assert.equal(r.model, "gemini-4-hydrogen");
});

test("gemini: every error path maps to a distinct plain message", async () => {
  const cases = [
    [[errBody(400, '{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}')], "bad_key"],
    [[errBody(403)], "bad_key"],
    [[errBody(429), errBody(429), errBody(429), errBody(429)], "quota"],
    [[errBody(503), errBody(500), errBody(503), errBody(503)], "busy"],
    [[new TypeError("Load failed")], "network"],
    [[okBody({ steps: [], clarify: "" })], "not_understood"],
    [[{ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }), text: async () => "" }, { ok: true, status: 200, json: async () => ({}), text: async () => "" }], "not_understood"],
  ];
  for (const [seq, code] of cases) {
    const m = mockFetch([...seq]);
    const r = await interpretWithGemini("x", "k", "gemini-3.1-flash-lite", CTX, { ...G, fetchImpl: m.f });
    assert.equal(r.ok, false, code);
    assert.equal(r.error, code);
  }
  const off = await interpretWithGemini("x", "k", "m", CTX, { ...G, online: false });
  assert.equal(off.error, "network");
  const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
  const t = await interpretWithGemini("x", "k", "gemini-3.1-flash-lite", CTX, { ...G, fetchImpl: mockFetch([abort, abort, abort, abort]).f });
  assert.equal(t.error, "busy");
  const titles = ["bad_key", "quota", "network", "busy", "not_understood"].map((c) => describeGeminiError(c, "ru").title);
  assert.equal(new Set(titles).size, 5);
  for (const tt of titles) assert.ok(!/локальн/i.test(tt));
});

test("gemini: clarify question returned for an unfinished request", async () => {
  const m = mockFetch([okBody({ steps: [], clarify: "Что найти?" })]);
  const r = await interpretWithGemini("найди мне", "k", "gemini-3.1-flash-lite", CTX, { ...G, fetchImpl: m.f });
  assert.equal(r.ok, true);
  assert.equal(r.clarify, "Что найти?");
});

test("storage: old model migrated, key, contacts and addresses kept", async () => {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
  store.set("saydone_pwa_settings_v1", JSON.stringify({ lang: "ru", defaultMap: "waze", places: { home: "Home 1", work: "Work 2" }, contacts: [{ id: "1", name: "Мама", phone: "+371" }], geminiEnabled: true, geminiModel: "gemini-3.5-flash", speakReplies: true }));
  store.set("saydone_pwa_gemini_key_v1", "SECRET-KEY");
  const { loadSettings, saveSettings } = await import("../src/lib/iphone-pwa/storage.ts");
  const s = loadSettings();
  assert.equal(s.geminiModel, "gemini-3.1-flash-lite");
  assert.equal(s.geminiKey, "SECRET-KEY");
  assert.equal(s.geminiEnabled, true);
  assert.equal(s.places.home, "Home 1");
  assert.equal(s.contacts.length, 1);
  assert.equal(s.defaultMap, "waze");
  saveSettings(s);
  assert.ok(!store.get("saydone_pwa_settings_v1").includes("SECRET-KEY"));
  assert.equal(JSON.parse(store.get("saydone_pwa_settings_v1")).geminiModel, "gemini-3.1-flash-lite");
});

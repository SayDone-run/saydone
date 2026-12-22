// ==UserScript==
// @name         SayDone (iPhone Test)
// @namespace    https://github.com/SayDone-run/saydone
// @version      0.1.0-test.1
// @description  Local Russian & English page control for iPhone browsers (test version, zero network)
// @author       Viacheslav
// @match        https://*/*
// @match        http://*/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
/* SayDone iPhone Test v0.1.0-test.1 — MIT License — Viacheslav */
(function () {
  "use strict";
// --- safety.js ---
/**
 * SayDone iPhone — Safety rules (enforced locally, zero network).
 * 1. Stay completely inactive on banking, crypto-wallet, payment, and password-manager sites.
 * 2. Never read, fill, or click password, one-time-code (OTP/2FA), or payment card fields.
 * 3. Require explicit tap confirmation before any submit, send, post, purchase, or delete action.
 */

const BLOCKED_HOST_EXACT_OR_SUFFIX = [
  // Banking
  "chase.com",
  "bankofamerica.com",
  "wellsfargo.com",
  "citibank.com",
  "citi.com",
  "hsbc.com",
  "hsbc.co.uk",
  "barclays.co.uk",
  "revolut.com",
  "wise.com",
  "n26.com",
  "monzo.com",
  "starlingbank.com",
  "bunq.com",
  "swedbank.lv",
  "swedbank.ee",
  "swedbank.lt",
  "swedbank.se",
  "seb.lv",
  "seb.ee",
  "seb.lt",
  "seb.se",
  "citadele.lv",
  "luminor.lv",
  "privatbank.ua",
  "privat24.ua",
  "monobank.ua",
  "sberbank.ru",
  "tbank.ru",
  "tinkoff.ru",
  "alfabank.ru",
  "raiffeisen.ru",
  "ing.com",
  "deutsche-bank.de",
  "commerzbank.de",
  "sparkasse.de",
  "capitalone.com",
  "usbank.com",
  "pnc.com",
  "schwab.com",
  "fidelity.com",
  "vanguard.com",
  "interactivebrokers.com",

  // Crypto wallets & exchanges
  "metamask.io",
  "phantom.app",
  "rabby.io",
  "ledger.com",
  "trezor.io",
  "trustwallet.com",
  "coinbase.com",
  "binance.com",
  "kraken.com",
  "okx.com",
  "bybit.com",
  "bitget.com",
  "kucoin.com",
  "uniswap.org",
  "aave.com",
  "safe.global",
  "keplr.app",
  "solflare.com",
  "exodus.com",
  "blockchain.com",
  "myetherwallet.com",
  "gemini.com",
  "crypto.com",
  "bitstamp.net",
  "bitfinex.com",

  // Payment processors
  "paypal.com",
  "stripe.com",
  "pay.google.com",
  "adyen.com",
  "braintreepayments.com",
  "squareup.com",
  "square.com",
  "klarna.com",
  "payoneer.com",
  "skrill.com",
  "neteller.com",
  "liqpay.ua",
  "wayforpay.com",
  "fondy.eu",
  "checkout.com",
  "paddle.com",
  "lemonsqueezy.com",
  "venmo.com",
  "cash.app",

  // Password managers
  "1password.com",
  "1password.eu",
  "1password.ca",
  "bitwarden.com",
  "bitwarden.eu",
  "lastpass.com",
  "dashlane.com",
  "nordpass.com",
  "roboform.com",
  "keepersecurity.com",
  "enpass.io",
  "keepass.info",
  "pass.proton.me",
];

const BLOCKED_HOST_LABELS = new Set([
  "bank",
  "banking",
  "ibanking",
  "ebanking",
  "netbank",
  "onlinebanking",
  "wallet",
  "pay",
  "payments",
  "checkout",
  "vault",
  "passwords",
  "password",
  "1password",
  "bitwarden",
  "metamask",
]);

const BLOCKED_PATH_PATTERNS = [
  /^\/(checkout|payment|payments|pay|billing|wallet|passwords|vault)(\/|$)/i,
];

/**
 * Returns { blocked: boolean, reason: string | null } for a URL string.
 */
function checkBlockedUrl(urlStr) {
  if (!urlStr || typeof urlStr !== "string") {
    return { blocked: false, reason: null };
  }
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    return { blocked: false, reason: null };
  }

  const proto = parsed.protocol.toLowerCase();
  if (proto !== "http:" && proto !== "https:") {
    return { blocked: true, reason: "non-web-protocol" };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const path = parsed.pathname || "/";

  // Allow localhost / loopback for local testing unless path is explicitly sensitive
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "[::1]";

  if (!isLocal) {
    for (const domain of BLOCKED_HOST_EXACT_OR_SUFFIX) {
      if (host === domain || host.endsWith("." + domain)) {
        return { blocked: true, reason: "sensitive-site" };
      }
    }

    const labels = host.split(".");
    for (const label of labels) {
      if (BLOCKED_HOST_LABELS.has(label)) {
        return { blocked: true, reason: "sensitive-subdomain" };
      }
      if (/(^|-)bank(ing)?($|-)/i.test(label) || /(^|-)wallet($|-)/i.test(label)) {
        return { blocked: true, reason: "sensitive-host-keyword" };
      }
    }
  }

  // Specific path checks on known multi-service hosts (e.g. proton.me/pass, icloud.com/passwords)
  if ((host === "proton.me" || host.endsWith(".proton.me")) && /^\/pass(\/|$)/i.test(path)) {
    return { blocked: true, reason: "password-manager" };
  }
  if ((host === "icloud.com" || host.endsWith(".icloud.com")) && /^\/passwords(\/|$)/i.test(path)) {
    return { blocked: true, reason: "password-manager" };
  }

  if (!isLocal) {
    for (const re of BLOCKED_PATH_PATTERNS) {
      if (re.test(path)) {
        return { blocked: true, reason: "sensitive-path" };
      }
    }
  }

  return { blocked: false, reason: null };
}

function isBlockedUrl(urlStr) {
  return checkBlockedUrl(urlStr).blocked;
}

const SENSITIVE_AUTOCOMPLETE_TOKENS = new Set([
  "current-password",
  "new-password",
  "one-time-code",
  "cc-name",
  "cc-given-name",
  "cc-additional-name",
  "cc-family-name",
  "cc-number",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-csc",
  "cc-type",
]);

const PASSWORD_RE = /\b(pass(word|wd|code|phrase)?|pwd)\b|парол[ьяею]|секретн/i;
const OTP_RE = /\b(otp|2fa|mfa|totp|one[-_\s]?time[-_\s]?(code|pass|pin)|verification[-_\s]?code|security[-_\s]?code|auth[-_\s]?code|sms[-_\s]?code|pin[-_\s]?code)\b|одноразов\S*\s*код|код\s*(подтвержд|из\s*смс|безопасност)|смс[-_\s]?код|пин[-_\s]?код/i;
const CARD_RE = /\b(card[-_\s]?(num(ber)?|no|holder|code|exp)|credit[-_\s]?card|debit[-_\s]?card|cvv2?|cvc2?|csc|ccv|expir(y|ation)|mm\s*\/\s*yy|iban|swift|routing[-_\s]?num(ber)?)\b|номер\s*карт|владел\S*\s*карт|срок\s*действ|код\s*карт|банковск\S*\s*карт/i;

/**
 * Pure descriptor check for sensitive fields (works both in unit tests and on DOM elements).
 * descriptor: { tagName, type, autocomplete, name, id, placeholder, ariaLabel, labelText, inputMode }
 */
function classifySensitiveFieldDescriptor(desc) {
  if (!desc) return { sensitive: false, reason: null };
  const type = String(desc.type || "").toLowerCase().trim();
  if (type === "password") {
    return { sensitive: true, reason: "password" };
  }

  const ac = String(desc.autocomplete || "").toLowerCase().trim();
  if (ac) {
    for (const token of ac.split(/\s+/)) {
      if (SENSITIVE_AUTOCOMPLETE_TOKENS.has(token)) {
        if (token.includes("password")) return { sensitive: true, reason: "password" };
        if (token === "one-time-code") return { sensitive: true, reason: "otp" };
        return { sensitive: true, reason: "card" };
      }
    }
  }

  const combined = [
    desc.name,
    desc.id,
    desc.placeholder,
    desc.ariaLabel,
    desc.labelText,
    desc.dataTestId,
  ]
    .filter(Boolean)
    .join(" ");

  if (PASSWORD_RE.test(combined)) return { sensitive: true, reason: "password" };
  if (OTP_RE.test(combined)) return { sensitive: true, reason: "otp" };
  if (CARD_RE.test(combined)) return { sensitive: true, reason: "card" };

  return { sensitive: false, reason: null };
}

function extractFieldDescriptor(el) {
  if (!el || typeof el.getAttribute !== "function") return null;
  let labelText = "";
  try {
    if (el.labels && el.labels.length > 0) {
      labelText = Array.from(el.labels)
        .map((l) => (l.textContent || "").trim())
        .join(" ");
    } else if (el.id && el.ownerDocument) {
      const lbl = el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl) labelText = (lbl.textContent || "").trim();
    }
    if (!labelText && typeof el.closest === "function") {
      const parentLabel = el.closest("label");
      if (parentLabel) labelText = (parentLabel.textContent || "").trim();
    }
  } catch {
    // ignore DOM lookup errors
  }

  return {
    tagName: (el.tagName || "").toLowerCase(),
    type: el.getAttribute("type") || el.type || "",
    autocomplete: el.getAttribute("autocomplete") || "",
    name: el.getAttribute("name") || "",
    id: el.id || "",
    placeholder: el.getAttribute("placeholder") || "",
    ariaLabel: el.getAttribute("aria-label") || "",
    dataTestId: el.getAttribute("data-testid") || "",
    labelText,
  };
}

function isSensitiveElement(el) {
  if (!el) return { sensitive: false, reason: null };
  const direct = classifySensitiveFieldDescriptor(extractFieldDescriptor(el));
  if (direct.sensitive) return direct;

  // Also check if clicking a label/wrapper around a sensitive input
  if (typeof el.querySelector === "function") {
    const inner = el.querySelector("input, textarea");
    if (inner) {
      const innerCheck = classifySensitiveFieldDescriptor(extractFieldDescriptor(inner));
      if (innerCheck.sensitive) return innerCheck;
    }
  }
  return { sensitive: false, reason: null };
}

const CONFIRM_SUBMIT_RE = /\b(submit|send|confirm|apply|register|sign\s*up|create\s*account)\b|отправ(ить|ь)|подтверд(ить|и)|зарегистрир/i;
const CONFIRM_POST_RE = /\b(post|publish|tweet|reply|comment|share)\b|опубликов|вылож(ить|и)|прокоммент|поделит/i;
const CONFIRM_PURCHASE_RE = /\b(buy|purchase|pay|order|checkout|place\s*order|subscribe|donate|add\s*to\s*cart|complete\s*purchase)\b|купи(ть)?|оплат(ить|и)|заказ(ать|жи)|оформ(ить|и)|подпис(аться|ывай)|пожертвов/i;
const CONFIRM_DELETE_RE = /\b(delete|remove|erase|destroy|trash|clear\s*all|unsubscribe|cancel\s*subscription|deactivate|close\s*account)\b|удал(ить|и)|убр(ать|ери)|стереть|очист(ить|и)\s*вс|отпис(аться|ывай)|отмен(ить|и)\s*подпис/i;

/**
 * Pure descriptor check for actions that require explicit tap confirmation.
 * descriptor: { tagName, type, text, ariaLabel, value, name, id, formAction }
 */
function requiresConfirmationDescriptor(desc) {
  if (!desc) return { required: false, category: null };
  const tag = String(desc.tagName || "").toLowerCase();
  const type = String(desc.type || "").toLowerCase();

  const text = [
    desc.text,
    desc.ariaLabel,
    desc.title,
    desc.value,
    desc.name,
    desc.id,
  ]
    .filter(Boolean)
    .join(" ");

  if (CONFIRM_DELETE_RE.test(text)) return { required: true, category: "delete" };
  if (CONFIRM_PURCHASE_RE.test(text)) return { required: true, category: "purchase" };
  if (CONFIRM_POST_RE.test(text)) return { required: true, category: "post" };
  if (CONFIRM_SUBMIT_RE.test(text)) return { required: true, category: "submit" };

  if ((tag === "button" || tag === "input") && type === "submit") {
    return { required: true, category: "submit" };
  }

  return { required: false, category: null };
}

function requiresConfirmationElement(el) {
  if (!el || typeof el.getAttribute !== "function") {
    return { required: false, category: null };
  }
  const tag = (el.tagName || "").toLowerCase();
  const explicitType = el.getAttribute("type");
  // Note: <button> inside <form> defaults to type="submit" in HTML
  let effectiveType = (explicitType || "").toLowerCase();
  if (tag === "button" && !effectiveType && typeof el.closest === "function" && el.closest("form")) {
    effectiveType = "submit";
  }

  return requiresConfirmationDescriptor({
    tagName: tag,
    type: effectiveType,
    text: (el.innerText || el.textContent || "").trim().slice(0, 120),
    ariaLabel: el.getAttribute("aria-label") || "",
    title: el.getAttribute("title") || "",
    value: tag === "input" ? el.getAttribute("value") || "" : "",
    name: el.getAttribute("name") || "",
    id: el.id || "",
  });
}

// --- parser.js ---
/**
 * SayDone iPhone — Local RU & EN command parser (no API key, no network).
 */

const SITE_ALIASES = {
  google: "https://www.google.com",
  "гугл": "https://www.google.com",
  youtube: "https://www.youtube.com",
  "ютуб": "https://www.youtube.com",
  wikipedia: "https://en.wikipedia.org",
  "википедия": "https://ru.wikipedia.org",
  "википедию": "https://ru.wikipedia.org",
  github: "https://github.com",
  "гитхаб": "https://github.com",
  reddit: "https://www.reddit.com",
  "реддит": "https://www.reddit.com",
  habr: "https://habr.com",
  "хабр": "https://habr.com",
  duckduckgo: "https://duckduckgo.com",
  news: "https://news.ycombinator.com",
};

function stripQuotes(s) {
  return String(s || "")
    .trim()
    .replace(/^[«"'„]+|[»"'“]+$/g, "")
    .trim();
}

function cleanTarget(s) {
  const cleaned = stripQuotes(s)
    .replace(/^(?:на\s+)?(?:кнопку|кнопка|ссылку|ссылка|элемент|пункт|поле|вкладку)\s+/i, "")
    .replace(/^(?:the\s+)?(?:(?:button|link|item|tab|field)\s+)?/i, "")
    .replace(/\s+(?:button|link|field)$/i, "")
    .trim();
  return stripQuotes(cleaned);
}

function normalizeSiteUrl(raw) {
  const cleaned = stripQuotes(raw).replace(/[.,!?;]+$/g, "").trim();
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  if (SITE_ALIASES[lower]) return SITE_ALIASES[lower];

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch {
      return null;
    }
  }

  // Domain-like string: contains a dot and valid host chars, no spaces
  if (!/\s/.test(cleaned) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(cleaned)) {
    return "https://" + cleaned;
  }

  return null;
}

/**
 * Parse a Russian or English command string into a structured intent.
 * Returns one of:
 * - { type: "stop" }
 * - { type: "back" }
 * - { type: "scroll", direction: "up" | "down" | "top" | "bottom" }
 * - { type: "read" }
 * - { type: "open", url: string, raw: string }
 * - { type: "search", query: string }
 * - { type: "type", text: string, field: string }
 * - { type: "tap", target: string }
 * - { type: "unknown", raw: string }
 */
function parseCommand(input) {
  const raw = String(input || "").trim();
  if (!raw) return { type: "unknown", raw: "" };

  const normalized = raw.replace(/\s+/g, " ").replace(/[.!?]+$/g, "").trim();
  const lower = normalized.toLowerCase();

  // 1. STOP
  if (
    /^(стоп|стой|останови|остановись|хватит|прекрати|отмена|отмени|закрой|тихо|молчи|stop|cancel|halt|quiet|silence|shut up|close)$/i.test(
      lower,
    )
  ) {
    return { type: "stop" };
  }

  // 2. GO BACK
  if (
    /^(назад|вернись|вернись назад|вернуться|вернуться назад|предыдущая страница|предыдущую страницу|back|go back|previous|previous page)$/i.test(
      lower,
    )
  ) {
    return { type: "back" };
  }

  // 3. SCROLL TOP / BOTTOM / UP / DOWN
  if (
    /^(в начало|в самый верх|на самый верх|наверх страницы|прокрути в начало|прокрути наверх до конца|вверх до конца|до самого верха|scroll to top|scroll top|go to top|top of page|back to top|top)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "top" };
  }
  if (
    /^(в конец|в самый низ|вниз до конца|прокрути в конец|прокрути до конца|прокрути вниз до конца|до самого низа|scroll to bottom|scroll bottom|go to bottom|bottom of page|bottom)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "bottom" };
  }
  if (
    /^(вверх|наверх|выше|прокрути вверх|прокрути наверх|листай вверх|пролистай вверх|скролл вверх|scroll up|page up|move up|up)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "up" };
  }
  if (
    /^(вниз|ниже|прокрути вниз|листай вниз|пролистай вниз|скролл вниз|дальше|scroll down|page down|move down|down)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "down" };
  }

  // 4. READ ALOUD
  if (
    /^(прочитай|прочитай страницу|прочитай вслух|прочитай текст|читай|читай страницу|читай вслух|озвучь|озвучь страницу|read|read aloud|read page|read the page|read this|read this page|speak)$/i.test(
      lower,
    )
  ) {
    return { type: "read" };
  }

  // 5. TYPE / FILL INTO NAMED FIELD
  // RU: "в поле <field> введи/напиши <text>"
  let m = normalized.match(
    /^в\s+(?:поле\s+)?(.+?)\s+(?:введи|напиши|напечатай|вставь)\s+(.+)$/i,
  );
  if (m) {
    return { type: "type", field: cleanTarget(m[1]), text: stripQuotes(m[2]) };
  }

  // RU: "введи/напиши/напечатай/вставь <text> в [поле] <field>"
  m = normalized.match(
    /^(?:введи|напиши|напечатай|вставь)\s+(.+?)\s+в\s+(?:поле\s+)?(.+)$/i,
  );
  if (m) {
    return { type: "type", text: stripQuotes(m[1]), field: cleanTarget(m[2]) };
  }

  // RU: "заполни [поле] <field> [значением|текстом] <text>"
  m = normalized.match(
    /^заполни\s+(?:поле\s+)?(.+?)\s+(?:значением|текстом)\s+(.+)$/i,
  );
  if (m) {
    return { type: "type", field: cleanTarget(m[1]), text: stripQuotes(m[2]) };
  }

  // EN: "type/enter/write <text> in/into [the] <field>"
  m = normalized.match(
    /^(?:type|enter|write|put)\s+(.+?)\s+(?:into|in)\s+(.+)$/i,
  );
  if (m) {
    return { type: "type", text: stripQuotes(m[1]), field: cleanTarget(m[2]) };
  }

  // EN: "fill [in] <field> with <text>"
  m = normalized.match(/^fill\s+(?:in\s+)?(.+?)\s+with\s+(.+)$/i);
  if (m) {
    return { type: "type", field: cleanTarget(m[1]), text: stripQuotes(m[2]) };
  }

  // 6. SEARCH
  m = normalized.match(
    /^(?:найди|поищи|поиск|загугли|ищи|search\s+for|search|find|google|look\s+up)\s+(.+)$/i,
  );
  if (m) {
    const query = stripQuotes(m[1]);
    if (query) return { type: "search", query };
  }

  // 7. OPEN SITE (or tap if it's a non-URL label like "открой меню")
  m = normalized.match(
    /^(?:открой|открыть|перейди\s+на|зайди\s+на|open|go\s+to|visit|navigate\s+to)\s+(.+)$/i,
  );
  if (m) {
    const candidate = m[1].trim();
    const url = normalizeSiteUrl(candidate);
    if (url) {
      return { type: "open", url, raw: candidate };
    }
    // Not a domain or known site alias -> treat as tapping a link/button with that name
    const target = cleanTarget(candidate);
    if (target) return { type: "tap", target };
  }

  // 8. TAP / CLICK BUTTON OR LINK
  m = normalized.match(
    /^(?:нажми\s+на|нажми|кликни\s+на|кликни|тапни\s+на|тапни|выбери|перейди\s+по|кнопка|tap\s+on|tap|click\s+on|click|press|select|hit)\s+(.+)$/i,
  );
  if (m) {
    const target = cleanTarget(m[1]);
    if (target) return { type: "tap", target };
  }

  // Direct URL typed without verb
  const directUrl = normalizeSiteUrl(normalized);
  if (directUrl && /\./.test(normalized)) {
    return { type: "open", url: directUrl, raw: normalized };
  }

  return { type: "unknown", raw };
}

// --- dom.js ---
/**
 * SayDone iPhone — DOM discovery, matching, disambiguation, safe input filling & readable text extraction.
 */


function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ё]/g, "е")
    .replace(/[«»"'.,!?:;()\[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.closest && el.closest("[data-saydone-root='1']")) return false;
  let style;
  try {
    style = window.getComputedStyle(el);
  } catch {
    return false;
  }
  if (!style || style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (!rect || rect.width < 2 || rect.height < 2) return false;
  return true;
}

function getElementLabel(el) {
  if (!el) return "";
  const parts = [];
  const aria = el.getAttribute("aria-label");
  if (aria) parts.push(aria);
  const title = el.getAttribute("title");
  if (title) parts.push(title);
  const placeholder = el.getAttribute("placeholder");
  if (placeholder) parts.push(placeholder);

  // Associated <label>
  try {
    if (el.labels && el.labels.length > 0) {
      for (const lbl of el.labels) {
        if (lbl.textContent) parts.push(lbl.textContent);
      }
    } else if (el.id && el.ownerDocument) {
      const lbl = el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl && lbl.textContent) parts.push(lbl.textContent);
    }
    const parentLabel = el.closest && el.closest("label");
    if (parentLabel && parentLabel.textContent) parts.push(parentLabel.textContent);
  } catch {
    // ignore
  }

  const tag = (el.tagName || "").toLowerCase();
  if (tag === "input") {
    const t = (el.getAttribute("type") || "").toLowerCase();
    if (t === "submit" || t === "button" || t === "reset") {
      const v = el.getAttribute("value");
      if (v) parts.push(v);
    }
    const name = el.getAttribute("name");
    if (name) parts.push(name.replace(/[_-]+/g, " "));
  } else {
    const txt = (el.innerText || el.textContent || "").trim();
    if (txt) parts.push(txt.slice(0, 140));
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function getDisplayTitle(el) {
  const aria = el.getAttribute("aria-label");
  const placeholder = el.getAttribute("placeholder");
  const tag = (el.tagName || "").toLowerCase();
  let txt = "";
  if (tag === "input" || tag === "textarea" || tag === "select") {
    if (el.labels && el.labels.length > 0) {
      txt = (el.labels[0].textContent || "").trim();
    }
    if (!txt) txt = aria || placeholder || el.getAttribute("name") || tag;
  } else {
    txt = (el.innerText || el.textContent || "").trim() || aria || el.getAttribute("title") || tag;
  }
  txt = txt.replace(/\s+/g, " ").trim();
  return txt.length > 48 ? txt.slice(0, 47) + "…" : txt;
}

function scoreMatch(labelRaw, queryRaw) {
  const label = normalizeText(labelRaw);
  const query = normalizeText(queryRaw);
  if (!label || !query) return 0;

  if (label === query) return 100;
  if (label.startsWith(query + " ") || label.startsWith(query)) return 86;

  // Word-level exact inclusion
  const lWords = label.split(" ");
  const qWords = query.split(" ");
  if (qWords.every((qw) => lWords.includes(qw))) {
    return 80 - Math.min(20, (lWords.length - qWords.length) * 3);
  }

  if (label.includes(query)) return 68;

  // Prefix word match (handles Russian inflections like "поиска" vs "поиск", "отправить" vs "отправ")
  let hits = 0;
  for (const qw of qWords) {
    const stem = qw.length >= 5 ? qw.slice(0, qw.length - 1) : qw;
    if (lWords.some((lw) => lw.startsWith(stem) || (lw.length >= 5 && qw.startsWith(lw.slice(0, lw.length - 1))))) {
      hits++;
    }
  }
  if (hits === qWords.length) return 56;
  if (hits > 0 && hits / qWords.length >= 0.6) return 40;

  return 0;
}

/**
 * Find clickable elements matching a query.
 * Returns { matches: Array<{ el, score, title, sensitive, sensitiveReason }>, blockedMatch: object | null }
 */
function findClickableMatches(query) {
  const selector = [
    "a[href]",
    "button",
    "input[type='button']",
    "input[type='submit']",
    "input[type='reset']",
    "[role='button']",
    "[role='link']",
    "[role='tab']",
    "[role='menuitem']",
    "summary",
    "label",
  ].join(",");

  const nodes = Array.from(document.querySelectorAll(selector));
  const scored = [];
  const seen = new Set();

  for (const el of nodes) {
    if (seen.has(el) || !isElementVisible(el)) continue;
    seen.add(el);
    const label = getElementLabel(el);
    const score = scoreMatch(label, query);
    if (score >= 40) {
      const sens = isSensitiveElement(el);
      scored.push({
        el,
        score,
        title: getDisplayTitle(el),
        sensitive: sens.sensitive,
        sensitiveReason: sens.reason,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { matches: [], blockedMatch: null };

  const topScore = scored[0].score;
  const close = scored.filter((item) => item.score >= topScore - 10).slice(0, 6);
  const blocked = close.find((item) => item.sensitive);
  const safe = close.filter((item) => !item.sensitive);

  return {
    matches: safe,
    blockedMatch: safe.length === 0 && blocked ? blocked : null,
  };
}

/**
 * Find editable input/textarea/contenteditable elements matching a field name.
 */
function findFieldMatches(fieldQuery) {
  const selector = [
    "input:not([type='hidden']):not([type='submit']):not([type='button']):not([type='reset']):not([type='checkbox']):not([type='radio']):not([type='file'])",
    "textarea",
    "[contenteditable='true']",
    "[role='textbox']",
    "[role='searchbox']",
  ].join(",");

  const nodes = Array.from(document.querySelectorAll(selector));
  const scored = [];

  for (const el of nodes) {
    if (!isElementVisible(el)) continue;
    const label = getElementLabel(el);
    const score = scoreMatch(label, fieldQuery);
    if (score >= 40) {
      const sens = isSensitiveElement(el);
      scored.push({
        el,
        score,
        title: getDisplayTitle(el),
        sensitive: sens.sensitive,
        sensitiveReason: sens.reason,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { matches: [], blockedMatch: null };

  const topScore = scored[0].score;
  const close = scored.filter((item) => item.score >= topScore - 10).slice(0, 6);
  const blocked = close.find((item) => item.sensitive);
  const safe = close.filter((item) => !item.sensitive);

  return {
    matches: safe,
    blockedMatch: safe.length === 0 && blocked ? blocked : null,
  };
}

function findSearchInput() {
  const candidates = Array.from(
    document.querySelectorAll(
      "input[type='search'], [role='searchbox'], input[name*='search' i], input[name='q'], input[placeholder*='search' i], input[placeholder*='поиск' i], input[aria-label*='search' i], input[aria-label*='поиск' i]",
    ),
  );
  for (const el of candidates) {
    if (!isElementVisible(el)) continue;
    if (isSensitiveElement(el).sensitive) continue;
    return el;
  }
  return null;
}

/**
 * Safely fill a non-sensitive input/textarea/contenteditable and fire input/change events.
 */
function fillElementSafely(el, text) {
  const sens = isSensitiveElement(el);
  if (sens.sensitive) {
    return { ok: false, reason: sens.reason };
  }

  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }

  const tag = (el.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea") {
    const proto =
      tag === "textarea" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (el.isContentEditable) {
    el.textContent = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return { ok: true };
}

function clickElementSafely(el) {
  const sens = isSensitiveElement(el);
  if (sens.sensitive) {
    return { ok: false, reason: sens.reason };
  }
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  el.click();
  return { ok: true };
}

/**
 * Extract readable visible page text for speechSynthesis without reading any input values.
 */
function extractReadableText(maxChars = 2400) {
  const root =
    document.querySelector("article") ||
    document.querySelector("main") ||
    document.body;
  if (!root) return "";

  const blocks = root.querySelectorAll("h1, h2, h3, p, li");
  const chunks = [];
  let total = 0;

  for (const node of blocks) {
    if (!isElementVisible(node)) continue;
    if (node.closest("nav, footer, header, aside, [data-saydone-root='1']")) continue;
    // Skip nodes that contain password/form inputs
    if (node.querySelector("input, textarea, select")) continue;
    const t = (node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
    if (t.length < 3) continue;
    chunks.push(t);
    total += t.length + 2;
    if (total >= maxChars) break;
  }

  if (chunks.length === 0) {
    const fallback = (document.title || "").trim();
    return fallback;
  }

  return chunks.join(". ").slice(0, maxChars);
}

function getAccurateTargetRect(el) {
  if (!el || !el.isConnected) return null;
  const rect = el.getBoundingClientRect();
  if (!rect || rect.width < 2 || rect.height < 2) return null;
  const vw = window.innerWidth || document.documentElement.clientWidth || 390;
  const vh = window.innerHeight || document.documentElement.clientHeight || 844;
  // Hide if completely offscreen
  if (rect.right < 0 || rect.left > vw || rect.bottom < 0 || rect.top > vh) {
    return null;
  }
  let radius = 8;
  try {
    const cs = window.getComputedStyle(el);
    const parsed = parseFloat(cs.borderTopLeftRadius || "8");
    if (Number.isFinite(parsed)) radius = parsed;
  } catch {
    // ignore
  }
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    radius,
  };
}

// --- orbit.js ---
/**
 * SayDone iPhone — Pure micro-dot Orbit Core sphere renderer.
 * No ring, no satellite; metallic two-tone bloom under smoked obsidian glass.
 */

const PALETTE_BY_STATE = {
  idle: {
    primary: [242, 210, 148],
    secondary: [192, 154, 248],
    bloom: [216, 186, 232],
    bloomAlpha: 0.42,
    glint: 0.82,
  },
  listening: {
    primary: [164, 242, 118],
    secondary: [180, 234, 244],
    bloom: [152, 228, 128],
    bloomAlpha: 0.54,
    glint: 0.9,
  },
  thinking: {
    primary: [196, 134, 255],
    secondary: [136, 178, 252],
    bloom: [176, 128, 248],
    bloomAlpha: 0.56,
    glint: 0.92,
  },
  acting: {
    primary: [250, 206, 116],
    secondary: [192, 226, 252],
    bloom: [238, 194, 114],
    bloomAlpha: 0.54,
    glint: 0.92,
  },
  confirm: {
    primary: [244, 146, 128],
    secondary: [236, 212, 186],
    bloom: [232, 138, 124],
    bloomAlpha: 0.52,
    glint: 0.88,
  },
  done: {
    primary: [138, 240, 172],
    secondary: [196, 162, 252],
    bloom: [148, 226, 188],
    bloomAlpha: 0.52,
    glint: 0.88,
  },
};

const SPEED_BY_STATE = {
  idle: 0.45,
  listening: 1.35,
  thinking: 1.85,
  acting: 1.55,
  confirm: 0.65,
  done: 0.45,
};

function buildSphereDots(latSteps = 20, ringMax = 38) {
  const dots = [];
  let idx = 0;
  for (let i = 1; i < latSteps; i++) {
    const phi = (i / latSteps) * Math.PI;
    const ringCount = Math.max(8, Math.round(Math.sin(phi) * ringMax));
    for (let j = 0; j < ringCount; j++) {
      const theta = (j / ringCount) * Math.PI * 2;
      const seed = (((Math.sin(++idx * 12.9898) * 43758.5453) % 1) + 1) % 1;
      dots.push({ theta, phi, seed });
    }
  }
  return dots;
}

const SPHERE_DOTS = buildSphereDots(20, 38);

function lerpRgb(cur, tgt, k) {
  return [
    cur[0] + (tgt[0] - cur[0]) * k,
    cur[1] + (tgt[1] - cur[1]) * k,
    cur[2] + (tgt[2] - cur[2]) * k,
  ];
}

function createOrbitCore(canvas, size = 40) {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { setState() {}, destroy() {} };
  }

  const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 2));
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = size + "px";
  canvas.style.height = size + "px";
  ctx.scale(dpr, dpr);

  let state = "idle";
  let raf = 0;
  let phase = 0;
  let lastNow = performance.now();
  let destroyed = false;

  const initPal = PALETTE_BY_STATE.idle;
  let p1 = [...initPal.primary];
  let p2 = [...initPal.secondary];
  let bl = [...initPal.bloom];
  let blAlpha = initPal.bloomAlpha;
  let glintLvl = initPal.glint;

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const drawFrame = (now) => {
    if (destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    const speed = reducedMotion ? 0.12 : SPEED_BY_STATE[state] || 0.45;
    phase += dt * speed;

    const tp = PALETTE_BY_STATE[state] || PALETTE_BY_STATE.idle;
    const cf = Math.min(1, dt * 3.8);
    p1 = lerpRgb(p1, tp.primary, cf);
    p2 = lerpRgb(p2, tp.secondary, cf);
    bl = lerpRgb(bl, tp.bloom, cf);
    blAlpha += (tp.bloomAlpha - blAlpha) * cf;
    glintLvl += (tp.glint - glintLvl) * cf;

    const cx = size / 2;
    const cy = size / 2;
    const sphereR = size * 0.44;

    ctx.clearRect(0, 0, size, size);

    // 1. Obsidian glass core
    const coreGrad = ctx.createRadialGradient(
      cx - sphereR * 0.28,
      cy - sphereR * 0.28,
      sphereR * 0.08,
      cx,
      cy,
      sphereR * 1.04,
    );
    coreGrad.addColorStop(0, "#1c1d22");
    coreGrad.addColorStop(0.6, "#0d0e12");
    coreGrad.addColorStop(1, "#040406");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Two-tone metallic subsurface bloom + rotating sheen
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR * 0.985, 0, Math.PI * 2);
    ctx.clip();

    const b1x = cx + Math.cos(phase * 0.48) * sphereR * 0.28;
    const b1y = cy + Math.sin(phase * 0.41) * sphereR * 0.24;
    const g1 = ctx.createRadialGradient(b1x, b1y, sphereR * 0.04, b1x, b1y, sphereR * 0.88);
    g1.addColorStop(0, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${blAlpha.toFixed(3)})`);
    g1.addColorStop(0.52, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${(blAlpha * 0.42).toFixed(3)})`);
    g1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g1;
    ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);

    const b2x = cx - Math.cos(phase * 0.37 + 0.9) * sphereR * 0.3;
    const b2y = cy - Math.sin(phase * 0.44 + 0.6) * sphereR * 0.26;
    const g2 = ctx.createRadialGradient(b2x, b2y, sphereR * 0.04, b2x, b2y, sphereR * 0.82);
    g2.addColorStop(0, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.78).toFixed(3)})`);
    g2.addColorStop(0.55, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.3).toFixed(3)})`);
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g2;
    ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);

    const ang = phase * 0.32;
    const sheen = ctx.createLinearGradient(
      cx + Math.cos(ang) * sphereR,
      cy + Math.sin(ang) * sphereR,
      cx - Math.cos(ang) * sphereR,
      cy - Math.sin(ang) * sphereR,
    );
    sheen.addColorStop(0, "rgba(0,0,0,0)");
    sheen.addColorStop(0.38, `rgba(${bl[0] | 0},${bl[1] | 0},${bl[2] | 0},${(blAlpha * 0.24).toFixed(3)})`);
    sheen.addColorStop(0.5, `rgba(${p1[0] | 0},${p1[1] | 0},${p1[2] | 0},${(blAlpha * 0.34).toFixed(3)})`);
    sheen.addColorStop(0.62, `rgba(${p2[0] | 0},${p2[1] | 0},${p2[2] | 0},${(blAlpha * 0.24).toFixed(3)})`);
    sheen.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);

    const vig = ctx.createRadialGradient(cx, cy, sphereR * 0.56, cx, cy, sphereR);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(0.84, "rgba(4,4,6,0.34)");
    vig.addColorStop(1, "rgba(2,2,4,0.68)");
    ctx.fillStyle = vig;
    ctx.fillRect(cx - sphereR, cy - sphereR, sphereR * 2, sphereR * 2);
    ctx.restore();

    // 3. Platinum micro-dot wave ribbons + selective anodized metallic glints
    const rotY = phase * 0.28;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);

    for (let i = 0; i < SPHERE_DOTS.length; i++) {
      const { theta, phi, seed } = SPHERE_DOTS[i];
      const sinPhi = Math.sin(phi);
      const x0 = sinPhi * Math.cos(theta);
      const y0 = Math.cos(phi);
      const z0 = sinPhi * Math.sin(theta);

      const x = x0 * cosR + z0 * sinR;
      const z = -x0 * sinR + z0 * cosR;
      const y = y0;

      if (z < -0.15) continue;

      const wave = Math.sin((x * 3.8 + y * 3.2) * 1.45 + Math.sin(y * 3.0) * 1.15 - phase * 0.85);
      const crest = 0.5 + 0.5 * wave;
      const disp = 1 + (crest - 0.5) * 0.11;

      const px = cx + x * sphereR * disp;
      const py = cy + y * sphereR * disp;

      const frontShade = Math.max(0.18, (z + 0.15) / 1.15);
      let rCol = 104 + crest * 150;
      let gCol = rCol;
      let bCol = Math.min(255, rCol + 4);
      let sizeBoost = 1;

      const pocket =
        0.5 + 0.5 * Math.sin(phi * 2.6 - phase * 0.78 + Math.cos(theta * 2.1 + phase * 0.52) * 1.35);
      if (crest > 0.48 && ((pocket > 0.58 && seed > 0.24) || (seed > 0.8 && pocket > 0.4))) {
        const tint = seed > 0.62 ? p2 : p1;
        const mix = glintLvl * Math.min(1, (crest - 0.44) * 1.85);
        rCol = rCol * (1 - mix) + tint[0] * mix;
        gCol = gCol * (1 - mix) + tint[1] * mix;
        bCol = bCol * (1 - mix) + tint[2] * mix;
        sizeBoost = 1.14;
      }

      const alpha = Math.min(0.98, frontShade * (0.28 + crest * 0.72) * (sizeBoost > 1 ? 1.12 : 1));
      const dotSize = Math.max(0.85, (size / 42) * (0.68 + crest * 0.56) * sizeBoost);

      ctx.fillStyle = `rgba(${rCol | 0},${gCol | 0},${bCol | 0},${alpha.toFixed(2)})`;
      ctx.fillRect(px - dotSize * 0.5, py - dotSize * 0.5, dotSize, dotSize);
    }

    raf = requestAnimationFrame(drawFrame);
  };

  raf = requestAnimationFrame(drawFrame);

  return {
    setState(next) {
      if (PALETTE_BY_STATE[next]) state = next;
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
    },
  };
}

// --- ui.js ---
/**
 * SayDone iPhone — Shadow DOM UI (draggable 40px Orbit Core with 44px tap target,
 * compact obsidian/white/silver input bar, target follower outline, disambiguation, confirmation).
 */



const STYLES = `
:host {
  all: initial;
  --sd-font: "Inter Tight", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif;
  --sd-bg: rgba(11, 12, 16, 0.94);
  --sd-bg-solid: #0b0c10;
  --sd-ink: #f5f6f8;
  --sd-silver: rgba(224, 228, 236, 0.74);
  --sd-line: rgba(255, 255, 255, 0.13);
  --sd-safe-top: env(safe-area-inset-top, 0px);
  --sd-safe-right: env(safe-area-inset-right, 0px);
  --sd-safe-bottom: env(safe-area-inset-bottom, 0px);
  --sd-safe-left: env(safe-area-inset-left, 0px);
}

* {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}

.sd-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483646;
  font-family: var(--sd-font);
  font-weight: 300;
  letter-spacing: -0.015em;
  color: var(--sd-ink);
}

.sd-orb-btn {
  position: fixed;
  width: 44px;
  height: 44px;
  padding: 2px;
  margin: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  touch-action: none;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition: left 240ms cubic-bezier(0.22, 1, 0.36, 1), top 240ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms ease;
  filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.45));
}

.sd-orb-btn.dragging {
  transition: none;
  transform: scale(1.06);
}

.sd-orb-btn:active {
  transform: scale(0.95);
}

.sd-orb-canvas {
  display: block;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  pointer-events: none;
}

.sd-outline {
  position: fixed;
  pointer-events: none;
  border: 1.5px solid rgba(22, 24, 30, 0.78);
  box-shadow: 0 0 0 1px rgba(245, 247, 250, 0.88), 0 4px 16px rgba(0, 0, 0, 0.12);
  opacity: 0;
  transition: opacity 160ms ease, left 140ms ease, top 140ms ease, width 140ms ease, height 140ms ease;
}

.sd-outline.visible {
  opacity: 1;
}

.sd-outline.confirm-mode {
  border-color: rgba(218, 96, 76, 0.92);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.85), 0 4px 16px rgba(218, 96, 76, 0.22);
}

.sd-choice-box {
  position: fixed;
  pointer-events: none;
  border: 1.25px solid rgba(226, 230, 238, 0.82);
  border-radius: 8px;
}

.sd-choice-num {
  position: absolute;
  top: -10px;
  left: -10px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--sd-bg-solid);
  color: var(--sd-ink);
  font-size: 11px;
  font-weight: 500;
  line-height: 20px;
  text-align: center;
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.sd-panel {
  position: fixed;
  left: calc(12px + var(--sd-safe-left));
  right: calc(12px + var(--sd-safe-right));
  bottom: calc(14px + var(--sd-safe-bottom));
  max-width: 440px;
  margin: 0 auto;
  padding: 12px 14px;
  border-radius: 20px;
  background: var(--sd-bg);
  -webkit-backdrop-filter: blur(22px) saturate(140%);
  backdrop-filter: blur(22px) saturate(140%);
  border: 1px solid var(--sd-line);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.52);
  pointer-events: auto;
  display: none;
  flex-direction: column;
  gap: 10px;
}

.sd-panel.open {
  display: flex;
}

.sd-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 20px;
}

.sd-status {
  font-size: 13px;
  font-weight: 300;
  color: var(--sd-silver);
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: none;
  border: 0;
  padding: 0;
}

.sd-status.shimmer {
  background: linear-gradient(90deg, rgba(205, 210, 222, 0.55) 0%, #ffffff 50%, rgba(205, 210, 222, 0.55) 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: sd-shimmer 1.8s linear infinite;
}

@keyframes sd-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}

.sd-close-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--sd-silver);
  font-family: var(--sd-font);
  font-size: 18px;
  font-weight: 300;
  line-height: 1;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.sd-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sd-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.05);
  color: var(--sd-ink);
  font-family: var(--sd-font);
  font-size: 16px;
  font-weight: 300;
  letter-spacing: -0.015em;
  outline: none;
}

.sd-input::placeholder {
  color: rgba(215, 220, 232, 0.45);
}

.sd-input:focus {
  border-color: rgba(255, 255, 255, 0.32);
}

.sd-icon-btn {
  appearance: none;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 999px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.07);
  color: var(--sd-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}

.sd-icon-btn.primary {
  background: #f5f6f8;
  color: #0b0c10;
  border-color: transparent;
}

.sd-icon-btn.active {
  background: rgba(164, 242, 118, 0.2);
  border-color: rgba(164, 242, 118, 0.55);
  color: #d8f8c4;
}

.sd-confirm-bar,
.sd-choices-bar {
  display: none;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--sd-line);
}

.sd-confirm-bar.open,
.sd-choices-bar.open {
  display: flex;
}

.sd-confirm-text {
  font-size: 14px;
  font-weight: 400;
  color: var(--sd-ink);
  line-height: 1.35;
}

.sd-confirm-actions {
  display: flex;
  gap: 8px;
}

.sd-action-btn {
  flex: 1;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.06);
  color: var(--sd-ink);
  font-family: var(--sd-font);
  font-size: 14px;
  font-weight: 400;
  cursor: pointer;
}

.sd-action-btn.confirm {
  background: #f5f6f8;
  color: #0b0c10;
  border-color: transparent;
  font-weight: 500;
}

.sd-choice-btn {
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.05);
  color: var(--sd-ink);
  font-family: var(--sd-font);
  font-size: 14px;
  font-weight: 300;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.sd-choice-idx {
  color: var(--sd-silver);
  font-size: 12px;
  font-weight: 500;
  min-width: 16px;
}
`;

function injectStyles(shadowRoot) {
  try {
    if (typeof CSSStyleSheet !== "undefined" && "adoptedStyleSheets" in shadowRoot) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      shadowRoot.adoptedStyleSheets = [sheet];
      return;
    }
  } catch {
    // Fallback to <style>
  }
  try {
    const style = document.createElement("style");
    style.textContent = STYLES;
    shadowRoot.appendChild(style);
  } catch {
    // Strict CSP fallback: nothing thrown
  }
}

function createSvgIcon(pathD, size = 18) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", pathD);
  svg.appendChild(path);
  return svg;
}

function createSayDoneUI({ onCommand, onStop }) {
  const host = document.createElement("div");
  host.setAttribute("data-saydone-root", "1");
  host.style.cssText = "all: initial; position: fixed; z-index: 2147483646; pointer-events: none;";

  const shadow = host.attachShadow({ mode: "open" });
  injectStyles(shadow);

  const layer = document.createElement("div");
  layer.className = "sd-layer";
  shadow.appendChild(layer);

  // Target outline
  const outline = document.createElement("div");
  outline.className = "sd-outline";
  layer.appendChild(outline);

  // Disambiguation overlays container
  const choiceOverlays = document.createElement("div");
  layer.appendChild(choiceOverlays);

  // Draggable 44px orb button with 40px micro-dot canvas
  const orbBtn = document.createElement("button");
  orbBtn.type = "button";
  orbBtn.className = "sd-orb-btn";
  orbBtn.setAttribute("aria-label", "SayDone");
  const canvas = document.createElement("canvas");
  canvas.className = "sd-orb-canvas";
  orbBtn.appendChild(canvas);
  layer.appendChild(orbBtn);

  const orbit = createOrbitCore(canvas, 40);

  // Compact input panel
  const panel = document.createElement("div");
  panel.className = "sd-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "SayDone");

  const topRow = document.createElement("div");
  topRow.className = "sd-top-row";
  const statusEl = document.createElement("div");
  statusEl.className = "sd-status";
  statusEl.textContent = "SayDone · диктуйте с клавиатуры или введите команду";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sd-close-btn";
  closeBtn.setAttribute("aria-label", "Закрыть");
  closeBtn.textContent = "×";
  topRow.appendChild(statusEl);
  topRow.appendChild(closeBtn);
  panel.appendChild(topRow);

  const inputRow = document.createElement("form");
  inputRow.className = "sd-input-row";
  const input = document.createElement("input");
  input.type = "text";
  input.className = "sd-input";
  input.autocomplete = "off";
  input.autocapitalize = "sentences";
  input.placeholder = "Прокрути вниз, нажми…, введи…";
  input.setAttribute("aria-label", "Команда SayDone");
  inputRow.appendChild(input);

  // Offer mic button ONLY if SpeechRecognition is genuinely available
  const SpeechRec =
    typeof window !== "undefined" &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);
  let micBtn = null;
  let recognition = null;
  let isListening = false;

  if (typeof SpeechRec === "function") {
    micBtn = document.createElement("button");
    micBtn.type = "button";
    micBtn.className = "sd-icon-btn";
    micBtn.setAttribute("aria-label", "Голосовой ввод");
    micBtn.appendChild(
      createSvgIcon("M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v3"),
    );
    inputRow.appendChild(micBtn);
  }

  const runBtn = document.createElement("button");
  runBtn.type = "submit";
  runBtn.className = "sd-icon-btn primary";
  runBtn.setAttribute("aria-label", "Выполнить");
  runBtn.appendChild(createSvgIcon("M5 12h14 M13 5l7 7-7 7"));
  inputRow.appendChild(runBtn);
  panel.appendChild(inputRow);

  // Confirmation bar
  const confirmBar = document.createElement("div");
  confirmBar.className = "sd-confirm-bar";
  const confirmText = document.createElement("div");
  confirmText.className = "sd-confirm-text";
  const confirmActions = document.createElement("div");
  confirmActions.className = "sd-confirm-actions";
  const confirmCancelBtn = document.createElement("button");
  confirmCancelBtn.type = "button";
  confirmCancelBtn.className = "sd-action-btn";
  confirmCancelBtn.textContent = "Отмена";
  const confirmOkBtn = document.createElement("button");
  confirmOkBtn.type = "button";
  confirmOkBtn.className = "sd-action-btn confirm";
  confirmOkBtn.textContent = "Подтвердить";
  confirmActions.appendChild(confirmCancelBtn);
  confirmActions.appendChild(confirmOkBtn);
  confirmBar.appendChild(confirmText);
  confirmBar.appendChild(confirmActions);
  panel.appendChild(confirmBar);

  // Disambiguation choices bar
  const choicesBar = document.createElement("div");
  choicesBar.className = "sd-choices-bar";
  panel.appendChild(choicesBar);

  layer.appendChild(panel);

  // Positioning & Drag state
  const ORB_SIZE = 44;
  const EDGE = 12;
  const GAP = 10;
  const OUTLINE_PAD = 4;

  let isOpen = false;
  let trackedTarget = null;
  let trackedConfirmMode = false;
  let pendingConfirm = null;
  let activeChoices = [];
  let userPos = null; // { x, y } when dragged

  function getViewport() {
    const vv = window.visualViewport;
    return {
      w: vv ? vv.width : window.innerWidth || 390,
      h: vv ? vv.height : window.innerHeight || 844,
    };
  }

  function clampOrb(x, y) {
    const { w, h } = getViewport();
    return {
      x: Math.max(EDGE, Math.min(w - ORB_SIZE - EDGE, x)),
      y: Math.max(EDGE + 10, Math.min(h - ORB_SIZE - EDGE - 16, y)),
    };
  }

  function getRestPos() {
    if (userPos) return clampOrb(userPos.x, userPos.y);
    const { w, h } = getViewport();
    return clampOrb(w - ORB_SIZE - EDGE, h - ORB_SIZE - 96);
  }

  function setOrbCoords(x, y) {
    const p = clampOrb(x, y);
    orbBtn.style.left = Math.round(p.x) + "px";
    orbBtn.style.top = Math.round(p.y) + "px";
  }

  function updateTrackedTarget() {
    if (!trackedTarget) {
      outline.classList.remove("visible", "confirm-mode");
      return;
    }
    const rect = getAccurateTargetRect(trackedTarget);
    if (!rect) {
      outline.classList.remove("visible", "confirm-mode");
      return;
    }

    const { w, h } = getViewport();
    const fx = Math.max(2, rect.x - OUTLINE_PAD);
    const fy = Math.max(2, rect.y - OUTLINE_PAD);
    const fw = Math.min(w - fx - 2, rect.width + OUTLINE_PAD * 2);
    const fh = Math.min(h - fy - 2, rect.height + OUTLINE_PAD * 2);
    const fr = Math.min(20, Math.max(6, rect.radius + OUTLINE_PAD));

    outline.style.left = fx.toFixed(1) + "px";
    outline.style.top = fy.toFixed(1) + "px";
    outline.style.width = fw.toFixed(1) + "px";
    outline.style.height = fh.toFixed(1) + "px";
    outline.style.borderRadius = fr.toFixed(1) + "px";
    outline.classList.add("visible");
    outline.classList.toggle("confirm-mode", trackedConfirmMode);

    // Move sphere beside the target (never covering it): left, right, above, below
    const midY = Math.max(EDGE, Math.min(h - ORB_SIZE - EDGE, fy + fh / 2 - ORB_SIZE / 2));
    const midX = Math.max(EDGE, Math.min(w - ORB_SIZE - EDGE, fx + fw / 2 - ORB_SIZE / 2));
    let ox, oy;
    if (fx - GAP - ORB_SIZE >= EDGE) {
      ox = fx - GAP - ORB_SIZE;
      oy = midY;
    } else if (fx + fw + GAP + ORB_SIZE <= w - EDGE) {
      ox = fx + fw + GAP;
      oy = midY;
    } else if (fy - GAP - ORB_SIZE >= EDGE) {
      ox = midX;
      oy = fy - GAP - ORB_SIZE;
    } else {
      ox = midX;
      oy = Math.min(h - ORB_SIZE - EDGE, fy + fh + GAP);
    }
    setOrbCoords(ox, oy);
  }

  function renderChoiceOverlays() {
    choiceOverlays.textContent = "";
    activeChoices.forEach((item, idx) => {
      const rect = getAccurateTargetRect(item.el);
      if (!rect) return;
      const box = document.createElement("div");
      box.className = "sd-choice-box";
      box.style.left = Math.max(2, rect.x - 3) + "px";
      box.style.top = Math.max(2, rect.y - 3) + "px";
      box.style.width = rect.width + 6 + "px";
      box.style.height = rect.height + 6 + "px";
      const num = document.createElement("span");
      num.className = "sd-choice-num";
      num.textContent = String(idx + 1);
      box.appendChild(num);
      choiceOverlays.appendChild(box);
    });
  }

  function onViewportChange() {
    if (trackedTarget) {
      updateTrackedTarget();
    } else {
      const p = getRestPos();
      setOrbCoords(p.x, p.y);
    }
    if (activeChoices.length > 0) {
      renderChoiceOverlays();
    }
  }

  window.addEventListener("scroll", onViewportChange, { capture: true, passive: true });
  window.addEventListener("resize", onViewportChange, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", onViewportChange);
    window.visualViewport.addEventListener("scroll", onViewportChange);
  }

  // Initial placement
  const initPos = getRestPos();
  setOrbCoords(initPos.x, initPos.y);

  // Drag + Tap handling on orbBtn
  let dragStart = null;
  let moved = false;

  orbBtn.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    try { orbBtn.setPointerCapture?.(e.pointerId); } catch { /* WebKit synthetic pointer */ }
    const rect = orbBtn.getBoundingClientRect();
    dragStart = {
      px: e.clientX,
      py: e.clientY,
      ox: rect.left,
      oy: rect.top,
    };
    moved = false;
  });

  orbBtn.addEventListener("pointermove", (e) => {
    if (!dragStart) return;
    const dx = e.clientX - dragStart.px;
    const dy = e.clientY - dragStart.py;
    if (!moved && Math.hypot(dx, dy) > 7) {
      moved = true;
      orbBtn.classList.add("dragging");
      trackedTarget = null;
      outline.classList.remove("visible", "confirm-mode");
    }
    if (moved) {
      const p = clampOrb(dragStart.ox + dx, dragStart.oy + dy);
      userPos = p;
      setOrbCoords(p.x, p.y);
    }
  });

  const endDrag = (e) => {
    if (!dragStart) return;
    orbBtn.classList.remove("dragging");
    if (moved) {
      // Snap gently to nearest left or right edge
      const { w } = getViewport();
      const cur = userPos || getRestPos();
      const snapX = cur.x + ORB_SIZE / 2 < w / 2 ? EDGE : w - ORB_SIZE - EDGE;
      userPos = clampOrb(snapX, cur.y);
      setOrbCoords(userPos.x, userPos.y);
    } else {
      togglePanel();
    }
    dragStart = null;
    try {
      orbBtn.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  orbBtn.addEventListener("pointerup", endDrag);
  orbBtn.addEventListener("pointercancel", () => {
    dragStart = null;
    orbBtn.classList.remove("dragging");
  });

  function setStatus(text, shimmer = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle("shimmer", Boolean(shimmer));
  }

  function clearConfirm() {
    pendingConfirm = null;
    confirmBar.classList.remove("open");
    trackedConfirmMode = false;
  }

  function clearChoices() {
    activeChoices = [];
    choicesBar.textContent = "";
    choicesBar.classList.remove("open");
    choiceOverlays.textContent = "";
  }

  function openPanel() {
    isOpen = true;
    panel.classList.add("open");
    setTimeout(() => {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
    }, 30);
  }

  function closePanel() {
    isOpen = false;
    panel.classList.remove("open");
    stopListening();
    clearConfirm();
    clearChoices();
    trackedTarget = null;
    outline.classList.remove("visible", "confirm-mode");
    const p = getRestPos();
    setOrbCoords(p.x, p.y);
    orbit.setState("idle");
  }

  function togglePanel() {
    if (isOpen) closePanel();
    else openPanel();
  }

  closeBtn.addEventListener("click", () => {
    onStop?.();
    closePanel();
  });

  inputRow.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = input.value.trim();
    if (!val) return;
    input.value = "";
    clearConfirm();
    clearChoices();
    onCommand?.(val);
  });

  confirmCancelBtn.addEventListener("click", () => {
    const fn = pendingConfirm?.onCancel;
    clearConfirm();
    trackedTarget = null;
    outline.classList.remove("visible", "confirm-mode");
    orbit.setState("idle");
    setStatus("Отменено");
    fn?.();
  });

  confirmOkBtn.addEventListener("click", () => {
    const fn = pendingConfirm?.onConfirm;
    clearConfirm();
    fn?.();
  });

  function stopListening() {
    if (recognition && isListening) {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }
    isListening = false;
    if (micBtn) micBtn.classList.remove("active");
  }

  if (micBtn && SpeechRec) {
    micBtn.addEventListener("click", () => {
      if (isListening) {
        stopListening();
        orbit.setState("idle");
        setStatus("Готово");
        return;
      }
      try {
        recognition = new SpeechRec();
        recognition.lang = navigator.language || "ru-RU";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        isListening = true;
        micBtn.classList.add("active");
        orbit.setState("listening");
        setStatus("Слушаю…", true);

        recognition.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
          stopListening();
          if (transcript) {
            input.value = transcript;
            onCommand?.(transcript);
          } else {
            orbit.setState("idle");
            setStatus("Не расслышал");
          }
        };
        recognition.onerror = () => {
          stopListening();
          orbit.setState("idle");
          setStatus("Диктовка недоступна — используйте микрофон на клавиатуре");
        };
        recognition.onend = () => {
          stopListening();
        };
        recognition.start();
      } catch {
        stopListening();
        orbit.setState("idle");
        setStatus("Используйте микрофон на клавиатуре");
      }
    });
  }

  return {
    host,
    shadow,
    openPanel,
    closePanel,
    setStatus,
    setState(s) {
      orbit.setState(s);
    },
    followTarget(el, confirmMode = false) {
      trackedTarget = el;
      trackedConfirmMode = confirmMode;
      try {
        const r = el.getBoundingClientRect();
        const { h } = getViewport();
        const panelReserve = isOpen ? 230 : 80;
        if (r.bottom > h - panelReserve || r.top < 24) {
          const targetY = window.scrollY + r.top - Math.max(48, (h - panelReserve - r.height) * 0.45);
          window.scrollTo({ top: Math.max(0, targetY), behavior: "instant" });
        }
      } catch {
        // ignore
      }
      updateTrackedTarget();
    },
    clearTarget() {
      trackedTarget = null;
      trackedConfirmMode = false;
      outline.classList.remove("visible", "confirm-mode");
      const p = getRestPos();
      setOrbCoords(p.x, p.y);
    },
    askConfirm(label, onConfirm, onCancel) {
      clearChoices();
      pendingConfirm = { onConfirm, onCancel };
      confirmText.textContent = label;
      confirmBar.classList.add("open");
      if (!isOpen) openPanel();
      orbit.setState("confirm");
      setStatus("Требуется подтверждение");
    },
    showChoices(items, onPick) {
      clearConfirm();
      activeChoices = items;
      choicesBar.textContent = "";
      items.forEach((item, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sd-choice-btn";
        const num = document.createElement("span");
        num.className = "sd-choice-idx";
        num.textContent = String(idx + 1);
        const txt = document.createElement("span");
        txt.textContent = item.title || "Элемент";
        btn.appendChild(num);
        btn.appendChild(txt);
        btn.addEventListener("click", () => {
          clearChoices();
          onPick(item);
        });
        choicesBar.appendChild(btn);
      });
      choicesBar.classList.add("open");
      renderChoiceOverlays();
      if (!isOpen) openPanel();
      orbit.setState("thinking");
      setStatus(`Найдено ${items.length} варианта — выберите`);
    },
    destroy() {
      stopListening();
      orbit.destroy();
      window.removeEventListener("scroll", onViewportChange, { capture: true });
      window.removeEventListener("resize", onViewportChange);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", onViewportChange);
        window.visualViewport.removeEventListener("scroll", onViewportChange);
      }
      host.remove();
    },
  };
}

// --- main.js ---
/**
 * SayDone iPhone — Entry point (shared by Orion WebExtension and Safari Userscript).
 * Zero network, zero telemetry, zero API keys.
 */





const GUARD_KEY = "__saydoneIphoneMounted";

function stopSpeaking() {
  try {
    if (typeof window.speechSynthesis !== "undefined") {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

function speakText(text, onEnd) {
  if (typeof window.speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const hasCyrillic = /[а-яё]/i.test(text);
    utter.lang = hasCyrillic ? "ru-RU" : "en-US";
    utter.rate = 1.0;
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

function boot() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.top !== window.self) return; // top frame only
  if (window[GUARD_KEY]) return;
  window[GUARD_KEY] = true;

  let ui = null;
  let clearTimer = null;

  function scheduleIdleReset(ms = 2600) {
    if (clearTimer) clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      if (!ui) return;
      ui.setState("idle");
    }, ms);
  }

  function executeTap(item) {
    const el = item.el;
    const confirm = requiresConfirmationElement(el);
    if (confirm.required) {
      ui.followTarget(el, true);
      ui.askConfirm(
        `Подтвердите действие: «${item.title}»?`,
        () => {
          ui.setState("acting");
          const res = clickElementSafely(el);
          if (!res.ok) {
            ui.setState("idle");
            ui.setStatus("Заблокировано: защищённое поле");
            return;
          }
          ui.setState("done");
          ui.setStatus(`Нажато: ${item.title}`);
          scheduleIdleReset();
        },
        () => {
          ui.setStatus("Действие отменено");
        },
      );
      return;
    }

    ui.followTarget(el, false);
    ui.setState("acting");
    const res = clickElementSafely(el);
    if (!res.ok) {
      ui.setState("idle");
      ui.setStatus("Заблокировано: защищённое поле");
      return;
    }
    ui.setState("done");
    ui.setStatus(`Нажато: ${item.title}`);
    scheduleIdleReset();
  }

  function executeFill(item, text) {
    const el = item.el;
    ui.followTarget(el, false);
    ui.setState("acting");
    const res = fillElementSafely(el, text);
    if (!res.ok) {
      ui.clearTarget();
      ui.setState("idle");
      ui.setStatus("Заблокировано: пароль, код или карта");
      return;
    }
    ui.setState("done");
    ui.setStatus(`Введено в «${item.title}»`);
    scheduleIdleReset();
  }

  function handleCommand(rawText) {
    if (!ui) return;
    if (isBlockedUrl(window.location.href)) {
      unmount();
      return;
    }

    const cmd = parseCommand(rawText);

    if (cmd.type === "stop") {
      stopSpeaking();
      ui.clearTarget();
      ui.setState("idle");
      ui.setStatus("Остановлено");
      return;
    }

    if (cmd.type === "back") {
      ui.setState("acting");
      ui.setStatus("Назад…");
      window.history.back();
      return;
    }

    if (cmd.type === "scroll") {
      ui.setState("acting");
      const step = Math.round((window.innerHeight || 700) * 0.72);
      if (cmd.direction === "top") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        ui.setStatus("В начало страницы");
      } else if (cmd.direction === "bottom") {
        const maxY = Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0);
        window.scrollTo({ top: maxY, behavior: "smooth" });
        ui.setStatus("В конец страницы");
      } else if (cmd.direction === "up") {
        window.scrollBy({ top: -step, behavior: "smooth" });
        ui.setStatus("Прокрутка вверх");
      } else {
        window.scrollBy({ top: step, behavior: "smooth" });
        ui.setStatus("Прокрутка вниз");
      }
      ui.setState("done");
      scheduleIdleReset(1400);
      return;
    }

    if (cmd.type === "read") {
      const text = extractReadableText();
      if (!text) {
        ui.setState("idle");
        ui.setStatus("Нет текста для чтения");
        return;
      }
      ui.setState("acting");
      const ok = speakText(text, () => {
        if (ui) {
          ui.setState("idle");
          ui.setStatus("Чтение завершено");
        }
      });
      if (ok) {
        ui.setStatus("Читаю страницу… (скажите «стоп»)", true);
      } else {
        ui.setState("idle");
        ui.setStatus("Озвучка недоступна в этом браузере");
      }
      return;
    }

    if (cmd.type === "open") {
      if (isBlockedUrl(cmd.url)) {
        ui.setState("idle");
        ui.setStatus("SayDone отключён на банковских и платёжных сайтах");
        return;
      }
      ui.setState("acting");
      ui.setStatus(`Открываю ${cmd.url}`);
      window.location.assign(cmd.url);
      return;
    }

    if (cmd.type === "search") {
      const searchEl = findSearchInput();
      if (searchEl) {
        ui.followTarget(searchEl, false);
        const res = fillElementSafely(searchEl, cmd.query);
        if (res.ok) {
          ui.setState("done");
          ui.setStatus(`Введено в поиск: «${cmd.query}»`);
          scheduleIdleReset();
          return;
        }
      }
      ui.setState("acting");
      ui.setStatus(`Поиск: ${cmd.query}`);
      window.location.assign("https://www.google.com/search?q=" + encodeURIComponent(cmd.query));
      return;
    }

    if (cmd.type === "type") {
      const { matches, blockedMatch } = findFieldMatches(cmd.field);
      if (blockedMatch) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus("Заблокировано: SayDone не трогает пароли, коды и карты");
        return;
      }
      if (matches.length === 0) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus(`Поле «${cmd.field}» не найдено`);
        return;
      }
      if (matches.length === 1) {
        executeFill(matches[0], cmd.text);
        return;
      }
      ui.showChoices(matches, (picked) => executeFill(picked, cmd.text));
      return;
    }

    if (cmd.type === "tap") {
      const { matches, blockedMatch } = findClickableMatches(cmd.target);
      if (blockedMatch) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus("Заблокировано: защищённое поле");
        return;
      }
      if (matches.length === 0) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus(`Элемент «${cmd.target}» не найден`);
        return;
      }
      if (matches.length === 1) {
        executeTap(matches[0]);
        return;
      }
      ui.showChoices(matches, (picked) => executeTap(picked));
      return;
    }

    ui.setState("idle");
    ui.setStatus("Не понял команду. Попробуйте: вниз, нажми…, введи…");
  }

  function mount() {
    if (ui) return;
    if (isBlockedUrl(window.location.href)) return;
    const container = document.documentElement || document.body;
    if (!container) return;
    ui = createSayDoneUI({
      onCommand: handleCommand,
      onStop: stopSpeaking,
    });
    container.appendChild(ui.host);
  }

  function unmount() {
    stopSpeaking();
    if (clearTimer) clearTimeout(clearTimer);
    if (ui) {
      ui.destroy();
      ui = null;
    }
  }

  function syncForUrl() {
    if (isBlockedUrl(window.location.href)) {
      unmount();
    } else if (!ui) {
      mount();
    } else if (!ui.host.isConnected) {
      const container = document.documentElement || document.body;
      if (container) container.appendChild(ui.host);
    }
  }

  // SPA navigation hooks
  try {
    const origPush = window.history.pushState;
    const origReplace = window.history.replaceState;
    if (typeof origPush === "function") {
      window.history.pushState = function (...args) {
        const ret = origPush.apply(this, args);
        setTimeout(syncForUrl, 0);
        return ret;
      };
    }
    if (typeof origReplace === "function") {
      window.history.replaceState = function (...args) {
        const ret = origReplace.apply(this, args);
        setTimeout(syncForUrl, 0);
        return ret;
      };
    }
  } catch {
    // ignore if history is non-writable
  }

  window.addEventListener("popstate", syncForUrl);
  window.addEventListener("hashchange", syncForUrl);

  // Re-attach if an SPA replaces document.body/children
  if (typeof MutationObserver !== "undefined" && document.documentElement) {
    const mo = new MutationObserver(() => {
      if (ui && !ui.host.isConnected && !isBlockedUrl(window.location.href)) {
        document.documentElement.appendChild(ui.host);
      }
    });
    mo.observe(document.documentElement, { childList: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncForUrl, { once: true });
  } else {
    syncForUrl();
  }
}

boot();

})();

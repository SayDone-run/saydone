/**
 * SayDone iPhone — Safety rules (enforced locally, zero network).
 * 1. Stay completely inactive on banking, crypto-wallet, payment, and password-manager sites.
 * 2. Never read, fill, or click password, one-time-code (OTP/2FA), or payment card fields.
 * 3. Require explicit tap confirmation before any submit, send, post, purchase, or delete action.
 */

export const BLOCKED_HOST_EXACT_OR_SUFFIX = [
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
export function checkBlockedUrl(urlStr) {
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

export function isBlockedUrl(urlStr) {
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
export function classifySensitiveFieldDescriptor(desc) {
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

export function extractFieldDescriptor(el) {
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

export function isSensitiveElement(el) {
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
export function requiresConfirmationDescriptor(desc) {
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

export function requiresConfirmationElement(el) {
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

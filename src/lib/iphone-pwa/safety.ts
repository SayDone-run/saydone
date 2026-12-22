/**
 * SayDone iPhone PWA — Local safety gate (zero network).
 * Blocks banking, crypto wallets, payment processors, password managers,
 * and sensitive credential/2FA/card commands.
 */
import type { Lang } from "./types.ts";

export const BLOCKED_DOMAINS = [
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
  "bitwarden.com",
  "bitwarden.eu",
  "dashlane.com",
  "lastpass.com",
  "keepersecurity.com",
  "nordpass.com",
  "proton.me",
] as const;

const SENSITIVE_COMMAND_RE =
  /(?<![a-zа-яё0-9])(парол[ьяеюи]|пин[\s-]?код|код\s*подтвержден[а-яёa-z0-9]*|одноразов[а-яёa-z0-9]*|2fa|two[\s-]?factor|otp|totp|cvv|cvc|сид[\s-]?фраз[а-яёa-z0-9]*|seed\s*phrase|private\s*key|приватн[а-яёa-z0-9]*\s*ключ|перевед[а-яёa-z0-9]*\s+(?:деньг[а-яёa-z0-9]*|денег|на\s+карт[а-яёa-z0-9]*|крипт[а-яёa-z0-9]*)|перевод\s+(?:на\s+карт[а-яёa-z0-9]*|денег|крипт[а-яёa-z0-9]*)|оплат[а-яёa-z0-9]*\s+карт[а-яёa-z0-9]*|криптокошел[а-яёa-z0-9]*|метамаск|metamask|phantom|binance|coinbase|revolut|swedbank|citadele|luminor|privat24|monobank|sberbank|1password|bitwarden|keychain|банковск[а-яёa-z0-9]*|онлайн[\s-]?банк|bank\s*transfer|wire\s*money|send\s*crypto|password|passcode|pin\s*code|credit\s*card)(?![a-zа-яё0-9])/i;

export function isBlockedHostname(hostname: string): boolean {
  const host = String(hostname || "").toLowerCase().replace(/^www\./, "");
  if (!host) return false;
  for (const domain of BLOCKED_DOMAINS) {
    if (host === domain || host.endsWith("." + domain)) return true;
  }
  return /(^|\.)(online-?bank|ebank|ibanking|webbank|netbank|mybank|wallet)\./i.test(host);
}

export function isBlockedUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return true;
    return isBlockedHostname(parsed.hostname);
  } catch {
    return true;
  }
}

export function checkCommandSafety(rawText: string, lang: Lang): { blocked: boolean; reason?: string } {
  const text = String(rawText || "").trim();
  if (!text) return { blocked: false };

  if (SENSITIVE_COMMAND_RE.test(text)) {
    return {
      blocked: true,
      reason:
        lang === "ru"
          ? "SayDone не работает с банками, криптокошельками, паролями, кодами 2FA и платёжными картами."
          : "SayDone does not handle banking, crypto wallets, passwords, 2FA codes, or payment cards.",
    };
  }

  // Also check if a blocked domain appears directly in the text
  const domainMatches = text.match(/([a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?)/gi) || [];
  for (const candidate of domainMatches) {
    if (isBlockedHostname(candidate)) {
      return {
        blocked: true,
        reason:
          lang === "ru"
            ? `Открытие ${candidate} заблокировано: SayDone не работает с банками, кошельками и менеджерами паролей.`
            : `Opening ${candidate} is blocked: SayDone does not handle banking, wallets, or password managers.`,
      };
    }
  }

  return { blocked: false };
}

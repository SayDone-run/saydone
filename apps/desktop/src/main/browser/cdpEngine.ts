import { attachFiles, downloadFile, type PageLink, type SavedFile } from "./pageFiles";
import { HUMAN_CHECK_FACTS_JS, HUMAN_CHECK_SELECTOR, findHumanCheck, type HumanCheckFacts } from "./humanCheck";
import { SEARCH_PATTERN, type ClickTargetMeta } from "../os/knownSafe";
import { isForeignSecretField } from "../os/riskWords";
import { spawn, type ChildProcess } from "node:child_process";
import {
  fillFieldScript,
  isConsentLabel,
  matchFormField,
  READ_FORM_SCRIPT,
  type PageFormField,
  type PageFormFillEntry,
  type PageFormFillResult,
  type RawPageFormField,
} from "./pageForm";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type {
  BoundingBox,
  BrowserSnapshotElement,
  TargetHighlightPayload,
} from "../../shared/types";
import { outlineVisibility, pageZoom, toScreenRect, type Rect } from "../../shared/targetGeometry";

export type ChromiumBrowserName =
  | "Chrome"
  | "Chromium"
  | "Brave"
  | "Edge"
  | "Arc"
  | "Opera"
  | "Vivaldi";

export interface BrowserCandidate {
  name: ChromiumBrowserName;
  executablePath: string;
}

export interface SensitiveUrlCheck {
  blocked: boolean;
  category?: "banking" | "crypto" | "password_manager" | "2fa" | "checkout" | "scheme";
  reason?: string;
}

export interface WindowMetrics {
  screenX: number;
  screenY: number;
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio?: number;
}

export interface PasswordFieldDescriptor {
  tag?: string;
  type?: string;
  name?: string;
  id?: string;
  autocomplete?: string;
  label?: string;
}

export interface CdpEngineOptions {
  port?: number;
  preferredBrowser?: ChromiumBrowserName;
  headless?: boolean;
  userDataDir?: string;
  actionDelayMs?: number;
  windowBounds?: { x: number; y: number; width: number; height: number };
  onTargetHighlight?: (payload: TargetHighlightPayload) => void;
  onTargetClear?: () => void;
  /** Scale factor of the display showing the browser window (DIP -> device px). */
  getDisplayScale?: (screenX: number, screenY: number) => number;
}

const BROWSER_CANDIDATES_BY_PLATFORM: Record<
  "darwin" | "win32" | "linux",
  Array<{ name: ChromiumBrowserName; paths: string[] }>
> = {
  darwin: [
    { name: "Chrome", paths: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"] },
    { name: "Arc", paths: ["/Applications/Arc.app/Contents/MacOS/Arc"] },
    { name: "Brave", paths: ["/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"] },
    { name: "Edge", paths: ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"] },
    { name: "Vivaldi", paths: ["/Applications/Vivaldi.app/Contents/MacOS/Vivaldi"] },
    { name: "Opera", paths: ["/Applications/Opera.app/Contents/MacOS/Opera"] },
    { name: "Chromium", paths: ["/Applications/Chromium.app/Contents/MacOS/Chromium"] },
  ],
  win32: [
    {
      name: "Chrome",
      paths: [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      ],
    },
    {
      name: "Edge",
      paths: [
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      ],
    },
    {
      name: "Brave",
      paths: [
        "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
        "C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
      ],
    },
    {
      name: "Vivaldi",
      paths: ["C:\\Program Files\\Vivaldi\\Application\\vivaldi.exe"],
    },
    {
      name: "Opera",
      paths: ["C:\\Program Files\\Opera\\opera.exe"],
    },
    {
      name: "Arc",
      paths: ["C:\\Program Files\\Arc\\Arc.exe"],
    },
    {
      name: "Chromium",
      paths: ["C:\\Program Files\\Chromium\\Application\\chrome.exe"],
    },
  ],
  linux: [
    {
      name: "Chrome",
      paths: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/local/bin/google-chrome"],
    },
    {
      name: "Chromium",
      paths: ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"],
    },
    {
      name: "Brave",
      paths: ["/usr/bin/brave-browser", "/usr/bin/brave", "/snap/bin/brave"],
    },
    {
      name: "Edge",
      paths: ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable"],
    },
    {
      name: "Vivaldi",
      paths: ["/usr/bin/vivaldi", "/usr/bin/vivaldi-stable"],
    },
    {
      name: "Opera",
      paths: ["/usr/bin/opera", "/snap/bin/opera"],
    },
    {
      name: "Arc",
      paths: ["/usr/bin/arc"],
    },
  ],
};

/**
 * Auto-detect installed Chromium-based browsers on macOS, Windows, or Linux.
 */
export function detectChromiumBrowsers(
  platform: NodeJS.Platform = process.platform,
  existsFn: (p: string) => boolean = fs.existsSync,
): BrowserCandidate[] {
  const key = platform === "darwin" ? "darwin" : platform === "win32" ? "win32" : "linux";
  const found: BrowserCandidate[] = [];
  for (const entry of BROWSER_CANDIDATES_BY_PLATFORM[key]) {
    for (const candidatePath of entry.paths) {
      if (existsFn(candidatePath)) {
        found.push({ name: entry.name, executablePath: candidatePath });
        break;
      }
    }
  }
  return found;
}

export function findFirstAvailableBrowser(
  preferred?: ChromiumBrowserName,
  platform: NodeJS.Platform = process.platform,
  existsFn: (p: string) => boolean = fs.existsSync,
): BrowserCandidate | null {
  const all = detectChromiumBrowsers(platform, existsFn);
  if (all.length === 0) return null;
  if (preferred) {
    const match = all.find((b) => b.name.toLowerCase() === preferred.toLowerCase());
    if (match) return match;
  }
  return all[0];
}

const BANKING_HOST_PATTERNS = [
  /(^|\.)chase\.com$/i,
  /(^|\.)bankofamerica\.com$/i,
  /(^|\.)wellsfargo\.com$/i,
  /(^|\.)citibank\.com$/i,
  /(^|\.)hsbc\./i,
  /(^|\.)barclays\./i,
  /(^|\.)revolut\.com$/i,
  /(^|\.)wise\.com$/i,
  /(^|\.)paypal\.com$/i,
  /(^|\.)swedbank\./i,
  /(^|\.)seb\.(lv|ee|lt|se)$/i,
  /(^|\.)luminor\./i,
  /(^|\.)citadele\./i,
  /(^|\.)privat24\.ua$/i,
  /(^|\.)monobank\.ua$/i,
  /(^|\.)(privatbank|oschadbank|raiffeisen|pumb|sensebank)\.ua$/i,
  /(^|\.)(sberbank|sber|tbank|tinkoff|vtb|alfabank|gazprombank|raiffeisen|psbank|sovcombank)\.ru$/i,
  /(^|\.)(belarusbank|priorbank|belinvestbank|alfabank|belapb|mtbank|bgpb)\.by$/i,
  /(^|\.)(kaspi|halykbank)\.kz$/i,
  /(^|\.)n26\.com$/i,
  /(^|\.)mercury\.com$/i,
  /(^|\.)schwab\.com$/i,
  /(^|\.)fidelity\.com$/i,
  /(^|\.)vanguard\.com$/i,
  /(^|\.)interactivebrokers\./i,
  /(^|\.)ibkr\./i,
  /\b(online-?bank|ebank|ibank|netbank|banking)\b/i,
];

const CRYPTO_HOST_PATTERNS = [
  /(^|\.)binance\.(com|us)$/i,
  /(^|\.)coinbase\.com$/i,
  /(^|\.)kraken\.com$/i,
  /(^|\.)okx\.com$/i,
  /(^|\.)bybit\.com$/i,
  /(^|\.)kucoin\.com$/i,
  /(^|\.)metamask\.io$/i,
  /(^|\.)phantom\.app$/i,
  /(^|\.)ledger\.com$/i,
  /(^|\.)trezor\.io$/i,
  /(^|\.)uniswap\.org$/i,
  /(^|\.)aave\.com$/i,
  /(^|\.)safe\.global$/i,
  /(^|\.)rabby\.io$/i,
  /(^|\.)blockchain\.com$/i,
];

const PASSWORD_MANAGER_PATTERNS = [
  /(^|\.)1password\.(com|eu|ca)$/i,
  /(^|\.)bitwarden\.(com|eu)$/i,
  /(^|\.)lastpass\.com$/i,
  /(^|\.)dashlane\.com$/i,
  /(^|\.)keepassxc\.org$/i,
  /(^|\.)nordpass\.com$/i,
  /^passwords\.google\.com$/i,
  /^pass\.proton\.me$/i,
];

const TWO_FA_PATH_PATTERNS = [
  /\/(2fa|mfa|totp|otp|two-factor|multi-factor|authenticator|webauthn|passkey|recovery-codes|security-keys)(\/|$|\?)/i,
  /[?&](otp|totp|mfa|2fa)=/i,
];

const CHECKOUT_URL_PATTERNS = [
  /^checkout\.stripe\.com$/i,
  /^pay\.google\.com$/i,
  /^pay\.stripe\.com$/i,
  /\/(checkout|payment|payments|pay-now|billing\/pay|wire-transfer|card-details)(\/|$|\?)/i,
];

/**
 * Fail-closed sensitive-domain & banking/crypto/password-manager/2FA/checkout guard.
 */
export function checkSensitiveUrl(rawUrl: string): SensitiveUrlCheck {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { blocked: true, category: "scheme", reason: "Blocked: empty URL." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      blocked: true,
      category: "scheme",
      reason: `Blocked: invalid URL "${trimmed}".`,
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      blocked: true,
      category: "scheme",
      reason: `Blocked: protocol "${parsed.protocol}" is not permitted for browser automation.`,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const fullPath = `${parsed.pathname}${parsed.search}`;

  if (PASSWORD_MANAGER_PATTERNS.some((re) => re.test(host))) {
    return {
      blocked: true,
      category: "password_manager",
      reason: `Blocked (fail-closed): password manager domain "${host}" is off-limits.`,
    };
  }

  if (BANKING_HOST_PATTERNS.some((re) => re.test(host))) {
    return {
      blocked: true,
      category: "banking",
      reason: `Blocked (fail-closed): banking or financial domain "${host}" is protected.`,
    };
  }

  if (CRYPTO_HOST_PATTERNS.some((re) => re.test(host))) {
    return {
      blocked: true,
      category: "crypto",
      reason: `Blocked (fail-closed): crypto wallet or exchange domain "${host}" is protected.`,
    };
  }

  if (TWO_FA_PATH_PATTERNS.some((re) => re.test(fullPath))) {
    return {
      blocked: true,
      category: "2fa",
      reason: `Blocked (fail-closed): 2FA/MFA verification URL "${host}${parsed.pathname}" requires manual human action.`,
    };
  }

  if (CHECKOUT_URL_PATTERNS.some((re) => re.test(host) || re.test(fullPath))) {
    return {
      blocked: true,
      category: "checkout",
      reason: `Blocked (fail-closed): checkout or payment page "${host}${parsed.pathname}" is protected.`,
    };
  }

  return { blocked: false };
}

/**
 * Fail-closed guard against typing into or reading password / OTP / card CVV inputs.
 */
export function isPasswordFieldDescriptor(el: PasswordFieldDescriptor): boolean {
  const type = (el.type ?? "").toLowerCase().trim();
  if (type === "password") return true;

  const ac = (el.autocomplete ?? "").toLowerCase().trim();
  if (
    ac.includes("password") ||
    ac === "one-time-code" ||
    ac.startsWith("cc-")
  ) {
    return true;
  }

  const combined = `${el.name ?? ""} ${el.id ?? ""} ${el.label ?? ""}`.toLowerCase();
  if (/(?:^|[^a-z0-9])(password|passwd|passcode|pin|cvv|cvc|csc|otp|totp|2fa|mfa|card[\s_-]*number|cardnumber|credit[\s_-]*card|debit[\s_-]*card|card[\s_-]*exp|expir[a-z]*|security[\s_-]*code|verification[\s_-]*code|sms[\s_-]*code|one[\s_-]*time[\s_-]*code|seed[\s_-]*phrase|private[\s_-]*key)(?:$|[^a-z0-9])/i.test(combined)) {
    return true;
  }
  if (/(?<!\p{L})(парол\p{L}*|пин[\s_-]*код|пін[\s_-]*код|номер[\s_-]*(?:карты|картки)|(?:срок|термін|строк)[\s_-]*(?:действия|дії)|код[\s_-]*(?:подтверждения|підтвердження|безопасности|безпеки)|одноразов\p{L}*[\s_-]*код)(?!\p{L})/iu.test(combined)) {
    return true;
  }

  return isForeignSecretField(combined);
}

/**
 * Convert a viewport-relative DOMRect to desktop screen-space coordinates
 * for the Orbit Core Target Follower overlay.
 */
export function viewportToScreenBbox(
  viewportRect: BoundingBox,
  metrics: WindowMetrics,
  displayScale = 1,
): BoundingBox {
  return toScreenRect(viewportRect, metrics, displayScale);
}

interface CdpTransport {
  send(data: string): void;
  close(): void;
  onMessage(cb: (data: string) => void): void;
  onClose(cb: () => void): void;
}

/**
 * Minimal WebSocket connector for local CDP endpoints (ws://127.0.0.1:<port>/...).
 * Uses global WebSocket when available, falling back to a self-contained RFC 6455 client over node:net.
 */
async function connectCdpWebSocket(wsUrl: string): Promise<CdpTransport> {
  const GlobalWs = (globalThis as unknown as { WebSocket?: typeof WebSocket }).WebSocket;
  if (typeof GlobalWs === "function") {
    return new Promise<CdpTransport>((resolve, reject) => {
      const ws = new GlobalWs(wsUrl);
      const msgListeners: Array<(d: string) => void> = [];
      const closeListeners: Array<() => void> = [];

      const onErr = () => reject(new Error(`Failed to connect CDP WebSocket: ${wsUrl}`));
      ws.addEventListener("error", onErr, { once: true });
      ws.addEventListener(
        "open",
        () => {
          ws.removeEventListener("error", onErr);
          resolve({
            send: (data: string) => ws.send(data),
            close: () => ws.close(),
            onMessage: (cb) => msgListeners.push(cb),
            onClose: (cb) => closeListeners.push(cb),
          });
        },
        { once: true },
      );
      ws.addEventListener("message", (ev: MessageEvent) => {
        const text = typeof ev.data === "string" ? ev.data : String(ev.data);
        for (const cb of msgListeners) cb(text);
      });
      ws.addEventListener("close", () => {
        for (const cb of closeListeners) cb();
      });
    });
  }

  // Fallback RFC 6455 client over node:net
  const parsed = new URL(wsUrl);
  const host = parsed.hostname;
  const port = Number(parsed.port || 80);
  const reqPath = parsed.pathname + parsed.search;

  return new Promise<CdpTransport>((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const key = crypto.randomBytes(16).toString("base64");
    const msgListeners: Array<(d: string) => void> = [];
    const closeListeners: Array<() => void> = [];
    let upgraded = false;
    let buffer = Buffer.alloc(0);

    const sendFrame = (payload: string, opcode = 0x1) => {
      const data = Buffer.from(payload, "utf8");
      const mask = crypto.randomBytes(4);
      let header: Buffer;
      if (data.length < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | data.length;
      } else if (data.length < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(data.length, 2);
      } else {
        header = Buffer.alloc(10);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 127;
        header.writeBigUInt64BE(BigInt(data.length), 2);
      }
      const masked = Buffer.alloc(data.length);
      for (let i = 0; i < data.length; i++) masked[i] = data[i] ^ mask[i % 4];
      socket.write(Buffer.concat([header, mask, masked]));
    };

    let fragBuf: Buffer[] = [];
    const parseFrames = () => {
      while (buffer.length >= 2) {
        const fin = (buffer[0] & 0x80) !== 0;
        const opcode = buffer[0] & 0x0f;
        let len = buffer[1] & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buffer.length < 4) return;
          len = buffer.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buffer.length < 10) return;
          len = Number(buffer.readBigUInt64BE(2));
          offset = 10;
        }
        if (buffer.length < offset + len) return;
        const payload = buffer.subarray(offset, offset + len);
        buffer = buffer.subarray(offset + len);

        if (opcode === 0x8) {
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          sendFrame(payload.toString("utf8"), 0xa);
          continue;
        }
        if (opcode === 0x1 || opcode === 0x0) {
          fragBuf.push(payload);
          if (fin) {
            const full = Buffer.concat(fragBuf).toString("utf8");
            fragBuf = [];
            for (const cb of msgListeners) cb(full);
          }
        }
      }
    };

    socket.on("error", reject);
    socket.on("connect", () => {
      socket.write(
        [
          `GET ${reqPath} HTTP/1.1`,
          `Host: ${host}:${port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Key: ${key}`,
          "Sec-WebSocket-Version: 13",
          "",
          "",
        ].join("\r\n"),
      );
    });

    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!upgraded) {
        const idx = buffer.indexOf("\r\n\r\n");
        if (idx === -1) return;
        const head = buffer.subarray(0, idx).toString("utf8");
        buffer = buffer.subarray(idx + 4);
        if (!head.includes("101")) {
          reject(new Error(`CDP WebSocket handshake rejected: ${head.split("\r\n")[0]}`));
          socket.destroy();
          return;
        }
        upgraded = true;
        resolve({
          send: (d: string) => sendFrame(d),
          close: () => socket.end(),
          onMessage: (cb) => msgListeners.push(cb),
          onClose: (cb) => closeListeners.push(cb),
        });
      }
      parseFrames();
    });

    socket.on("close", () => {
      for (const cb of closeListeners) cb();
    });
  });
}

export interface TrackSample {
  connected: boolean;
  href: string;
  rect: Rect | null;
  visibleRect: Rect | null;
  radius: number;
  metrics: WindowMetrics | null;
}

/** In-page: find a selector in the document, open shadow roots and same-origin iframes. */
/** What the bytes really are, whatever the address says. */
function imageType(data: Buffer): string | null {
  const head = data.toString("latin1", 0, 16);
  if (head.startsWith("\x89PNG")) return "png";
  if (head.startsWith("\xff\xd8\xff")) return "jpg";
  if (head.startsWith("GIF8")) return "gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "webp";
  if (head.slice(4, 12) === "ftypavif") return "avif";
  return null;
}

const DEEP_QUERY_FN = String.raw`function (sel) {
  const search = (root, frames) => {
    let el = null;
    try { el = root.querySelector(sel); } catch (e) { return null; }
    if (el) return { el, frames };
    for (const n of root.querySelectorAll('*')) {
      if (n.shadowRoot) { const r = search(n.shadowRoot, frames); if (r) return r; }
      if (n.tagName === 'IFRAME') {
        let doc = null;
        try { doc = n.contentDocument; } catch (e) { doc = null; }
        if (doc) { const r = search(doc, frames.concat([n])); if (r) return r; }
      }
    }
    return null;
  };
  const direct = search(document, []);
  if (direct) return direct;
  // Not a selector: take the words written on the control, but only when exactly one control has them.
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const said = sel.match(/(?:has-text|contains|text)\(\s*["']?(.+?)["']?\s*\)\s*$/i);
  const want = tidy((said ? said[1] : sel).replace(/^text\s*=\s*/i, '').replace(/^["'«“](.*)["'»”]$/, '$1'));
  if (!want) return null;
  const hits = [];
  const collect = (root, frames) => {
    for (const n of root.querySelectorAll('*')) {
      if (n.shadowRoot) collect(n.shadowRoot, frames);
      if (n.tagName === 'IFRAME') {
        let doc = null;
        try { doc = n.contentDocument; } catch (e) { doc = null; }
        if (doc) collect(doc, frames.concat([n]));
      }
      if (!n.matches('a[href], button, input, textarea, select, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [contenteditable="true"]')) continue;
      const box = n.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const field = /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName);
      const names = [n.getAttribute('aria-label'), n.getAttribute('placeholder'), n.getAttribute('title'), field ? '' : n.innerText || n.textContent,
        /^(button|submit|reset)$/.test(n.type) ? n.value : '', ...Array.from(n.labels || []).map((l) => l.innerText)];
      if (names.some((x) => tidy(x) === want)) hits.push({ el: n, frames });
    }
  };
  collect(document, []);
  return hits.length === 1 ? hits[0] : null;
}`;

/** In-page: bounds in top-level viewport CSS px, visible part after scroll/iframe clipping, radius, metrics. */
const MEASURE_FN = String.raw`function (t) {
  // innerWidth/innerHeight are rounded CSS px; at page zoom that rounding shifts the outline.
  // visualViewport gives the fractional size; add back any scrollbar it excludes.
  const de = document.documentElement, vv = window.visualViewport;
  const vw = vv ? vv.width * vv.scale + (window.innerWidth - de.clientWidth) : window.innerWidth;
  const vh = vv ? vv.height * vv.scale + (window.innerHeight - de.clientHeight) : window.innerHeight;
  const metrics = {
    screenX: window.screenX || window.screenLeft || 0,
    screenY: window.screenY || window.screenTop || 0,
    outerWidth: window.outerWidth || vw, outerHeight: window.outerHeight || vh,
    innerWidth: vw, innerHeight: vh,
    devicePixelRatio: window.devicePixelRatio || 1,
  };
  const dead = { connected: false, href: location.href, rect: null, visibleRect: null, radius: 0, metrics };
  const el = t && t.el;
  if (!el || !el.isConnected) return dead;
  let clip = { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity };
  const clipTo = (l, tp, rr, bb) => { clip = { l: Math.max(clip.l, l), t: Math.max(clip.t, tp), r: Math.min(clip.r, rr), b: Math.min(clip.b, bb) }; };
  const up = (n) => n.parentElement || (n.getRootNode && n.getRootNode() instanceof ShadowRoot ? n.getRootNode().host : null);
  const clipAncestors = (node, ox, oy) => {
    for (let p = up(node); p; p = up(p)) {
      const cs = p.ownerDocument.defaultView.getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(cs.overflowX + ' ' + cs.overflowY) && p !== p.ownerDocument.documentElement && p !== p.ownerDocument.body) {
        const pr = p.getBoundingClientRect();
        const l = ox + pr.left + p.clientLeft, tp = oy + pr.top + p.clientTop;
        clipTo(l, tp, l + p.clientWidth, tp + p.clientHeight);
      }
    }
  };
  let ox = 0, oy = 0;
  for (const f of (t.frames || [])) {
    if (!f.isConnected) return dead;
    clipAncestors(f, ox, oy);
    const fr = f.getBoundingClientRect();
    const fcs = f.ownerDocument.defaultView.getComputedStyle(f);
    const fx = ox + fr.left + f.clientLeft + parseFloat(fcs.paddingLeft || '0');
    const fy = oy + fr.top + f.clientTop + parseFloat(fcs.paddingTop || '0');
    clipTo(fx, fy, fx + f.contentWindow.innerWidth, fy + f.contentWindow.innerHeight);
    ox = fx; oy = fy;
  }
  clipAncestors(el, ox, oy);
  const r = el.getBoundingClientRect();
  const x = r.left + ox, y = r.top + oy, w = r.width, h = r.height;
  clipTo(0, 0, vw, vh);
  const vl = Math.max(x, clip.l), vt = Math.max(y, clip.t), vr = Math.min(x + w, clip.r), vb = Math.min(y + h, clip.b);
  const visibleRect = { x: vl, y: vt, width: Math.max(0, vr - vl), height: Math.max(0, vb - vt) };
  const rad = parseFloat(el.ownerDocument.defaultView.getComputedStyle(el).borderTopLeftRadius) || 0;
  return { connected: true, href: location.href, rect: { x, y, width: w, height: h }, visibleRect, radius: Math.min(rad, Math.min(w, h) / 2), metrics };
}`;

/** In-page: rAF loop only while an action runs; reports on change (+200ms heartbeat); stopped by __sdTrackStop. */
const TRACKER_FN = String.raw`function (measure) {
  if (window.__sdTrackStop) window.__sdTrackStop();
  let alive = true, last = '', lastSent = 0;
  const tick = (now) => {
    if (!alive) return;
    const key = JSON.stringify(measure(window.__sdTarget));
    if (key !== last || now - lastSent > 200) {
      last = key; lastSent = now;
      try { window.__sdTrackReport(key); } catch (e) {}
    }
    requestAnimationFrame(tick);
  };
  window.__sdTrackStop = () => { alive = false; window.__sdTrackStop = null; };
  requestAnimationFrame(tick);
}`;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

interface CdpTargetInfo {
  id: string;
  type: string;
  title: string;
  url: string;
  webSocketDebuggerUrl?: string;
}

const SNAPSHOT_SCRIPT = `(() => {
  const SELECTOR = 'a[href], button, input, textarea, select, [role="button"], [role="link"], [role="textbox"], [role="searchbox"], [role="tab"], [contenteditable="true"]';
  const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const metrics = {
    screenX: window.screenX || window.screenLeft || 0,
    screenY: window.screenY || window.screenTop || 0,
    outerWidth: window.outerWidth || vw,
    outerHeight: window.outerHeight || vh,
    innerWidth: vw,
    innerHeight: vh,
    devicePixelRatio: window.devicePixelRatio || 1,
  };

  const makeSelector = (el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    const name = el.getAttribute('name');
    if (name) return el.tagName.toLowerCase() + '[name="' + name.replace(/"/g, '\\"') + '"]';
    const aria = el.getAttribute('aria-label');
    if (aria) return el.tagName.toLowerCase() + '[aria-label="' + aria.replace(/"/g, '\\"') + '"]';
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 4) {
      let part = cur.tagName.toLowerCase();
      const parent = cur.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (siblings.length > 1) {
          part += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
        }
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(' > ');
  };

  const nodes = Array.from(document.querySelectorAll(SELECTOR));
  const elements = [];
  let nextId = 1;

  for (const el of nodes) {
    if (elements.length >= 80) break;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') < 0.05) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 6 || rect.height < 6) continue;
    if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;

    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const role = el.getAttribute('role') || (tag === 'a' ? 'link' : tag === 'button' ? 'button' : tag);
    const rawLabel = (
      el.getAttribute('aria-label') ||
      el.getAttribute('placeholder') ||
      el.getAttribute('title') ||
      el.innerText ||
      el.textContent ||
      el.getAttribute('name') ||
      el.id ||
      tag
    ).replace(/\\s+/g, ' ').trim().slice(0, 80);

    const isPassword =
      type === 'password' ||
      (el.getAttribute('autocomplete') || '').toLowerCase().includes('password');

    elements.push({
      id: nextId++,
      tag,
      role,
      label: rawLabel || tag,
      selector: makeSelector(el),
      type: type || undefined,
      name: el.getAttribute('name') || undefined,
      elId: el.id || undefined,
      autocomplete: el.getAttribute('autocomplete') || undefined,
      isPassword,
      viewportBbox: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    });
  }

  return {
    url: window.location.href,
    title: document.title || '',
    metrics,
    elements,
  };
})()`;

export class CdpBrowserEngine {
  private port: number;
  private preferredBrowser?: ChromiumBrowserName;
  private headless: boolean;
  private userDataDir: string;
  private actionDelayMs: number;
  private windowBounds: { x: number; y: number; width: number; height: number };
  private onTargetHighlight?: (payload: TargetHighlightPayload) => void;
  private onTargetClear?: () => void;
  private getDisplayScale?: (screenX: number, screenY: number) => number;
  private tracking: { label: string; tag: string; lastAt: number; timer: ReturnType<typeof setInterval> | null } | null = null;
  private bindingReady = false;
  private persistent = new Map<string, Set<(params: Record<string, unknown>) => void>>();
  /** Linger after an action before the live outline stops (ms). */
  public trackingLingerMs = 500;

  private transport: CdpTransport | null = null;
  private spawnedProcess: ChildProcess | null = null;
  private nextMsgId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private eventListeners = new Map<string, Set<(params: Record<string, unknown>) => void>>();
  private lastSnapshot: BrowserSnapshotElement[] = [];
  private activeBrowserName: string = "Chromium";

  constructor(options?: CdpEngineOptions) {
    const envPort = Number(process.env.SAYDONE_CDP_PORT);
    this.port = options?.port ?? (Number.isFinite(envPort) && envPort > 0 ? envPort : 9222);
    this.preferredBrowser = options?.preferredBrowser;
    this.headless = options?.headless ?? false;
    this.userDataDir =
      options?.userDataDir ?? path.join(os.tmpdir(), `saydone-cdp-profile-${this.port}`);
    this.actionDelayMs = options?.actionDelayMs ?? 360;
    // SAYDONE_BROWSER_WINDOW="x,y,width,height" places the browser window, for tests and filming.
    const asked = (process.env.SAYDONE_BROWSER_WINDOW ?? "").split(",").map(Number);
    const fromEnv = asked.length === 4 && asked.every(Number.isFinite) && asked[2] >= 400 && asked[3] >= 300
      ? { x: asked[0], y: asked[1], width: asked[2], height: asked[3] }
      : undefined;
    this.windowBounds = options?.windowBounds ?? fromEnv ?? { x: 0, y: 0, width: 1280, height: 720 };
    this.onTargetHighlight = options?.onTargetHighlight;
    this.onTargetClear = options?.onTargetClear;
    this.getDisplayScale = options?.getDisplayScale;
  }

  public setHighlightHandlers(handlers: {
    onTargetHighlight?: (payload: TargetHighlightPayload) => void;
    onTargetClear?: () => void;
  }): void {
    this.onTargetHighlight = handlers.onTargetHighlight;
    this.onTargetClear = handlers.onTargetClear;
  }

  public getActiveBrowserName(): string {
    return this.activeBrowserName;
  }

  private async probePort(port: number): Promise<CdpTargetInfo | null> {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(1200),
      });
      if (!res.ok) return null;
      const targets = (await res.json()) as CdpTargetInfo[];
      const page =
        targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl && !t.url.startsWith("devtools://")) ??
        targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      return page ?? null;
    } catch {
      return null;
    }
  }

  public async connectOrLaunch(): Promise<{ port: number; browser: string; url: string }> {
    if (this.transport) {
      return { port: this.port, browser: this.activeBrowserName, url: await this.getCurrentUrl() };
    }

    // 1. Try existing CDP session on configured port or fallback 9333
    const probePorts = this.port === 9222 ? [9222, 9333] : [this.port];
    let target: CdpTargetInfo | null = null;
    for (const p of probePorts) {
      target = await this.probePort(p);
      if (target) {
        this.port = p;
        break;
      }
    }

    // 2. If none running, auto-detect any Chromium browser and launch with CDP enabled
    if (!target) {
      const browser = findFirstAvailableBrowser(this.preferredBrowser);
      if (!browser) {
        throw new Error(
          "No Chromium-based browser found (checked Chrome, Chromium, Brave, Edge, Arc, Opera, Vivaldi).",
        );
      }
      this.activeBrowserName = browser.name;

      fs.mkdirSync(this.userDataDir, { recursive: true, mode: 0o700 });
      if (process.platform !== "win32") {
        try {
          fs.chmodSync(this.userDataDir, 0o700);
        } catch {
          // ignore if filesystem does not support chmod
        }
      }

      const args = [
        `--remote-debugging-port=${this.port}`,
        `--user-data-dir=${this.userDataDir}`,
        "--no-first-run",
        "--no-default-browser-check",
        `--window-size=${this.windowBounds.width},${this.windowBounds.height}`,
        `--window-position=${this.windowBounds.x},${this.windowBounds.y}`,
      ];
      if (this.headless) {
        args.push("--headless=new");
      }
      if (process.platform === "linux") {
        args.push("--no-sandbox", "--disable-dev-shm-usage");
      }
      args.push("about:blank");

      // Without a UTF-8 locale the browser on Linux cannot read or write file names in most languages.
      const locale = process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || "";
      const env = process.platform === "linux" && !/utf-?8/i.test(locale) ? { ...process.env, LC_ALL: "C.UTF-8" } : process.env;
      this.spawnedProcess = spawn(browser.executablePath, args, {
        stdio: "ignore",
        detached: false,
        env,
      });

      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        target = await this.probePort(this.port);
        if (target?.webSocketDebuggerUrl) break;
        await sleep(250);
      }
      if (!target?.webSocketDebuggerUrl) {
        throw new Error(`Timed out waiting for ${browser.name} CDP on port ${this.port}`);
      }
    }

    this.transport = await connectCdpWebSocket(target.webSocketDebuggerUrl!);
    this.transport.onMessage((raw) => this.handleCdpMessage(raw));
    this.transport.onClose(() => {
      this.transport = null;
      for (const [, p] of this.pending) p.reject(new Error("CDP connection closed"));
      this.pending.clear();
    });

    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("DOM.enable");

    return { port: this.port, browser: this.activeBrowserName, url: target.url };
  }

  private handleCdpMessage(raw: string): void {
    try {
      const msg = JSON.parse(raw) as {
        id?: number;
        result?: unknown;
        error?: { message?: string };
        method?: string;
        params?: Record<string, unknown>;
      };
      if (typeof msg.id === "number") {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(msg.error.message ?? "CDP error"));
        } else {
          entry.resolve(msg.result);
        }
      } else if (msg.method) {
        const always = this.persistent.get(msg.method);
        if (always) for (const cb of always) cb(msg.params ?? {});
        const listeners = this.eventListeners.get(msg.method);
        if (listeners) {
          for (const cb of listeners) cb(msg.params ?? {});
        }
      }
    } catch {
      // ignore malformed frame
    }
  }

  public send<T = Record<string, unknown>>(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<T> {
    if (!this.transport) {
      return Promise.reject(new Error("CDP not connected"));
    }
    const id = this.nextMsgId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.transport!.send(JSON.stringify({ id, method, params: params ?? {} }));
    });
  }

  private waitForEvent(method: string, timeoutMs = 10000): Promise<void> {
    return new Promise((resolve) => {
      let set = this.eventListeners.get(method);
      if (!set) {
        set = new Set();
        this.eventListeners.set(method, set);
      }
      const timer = setTimeout(() => {
        set?.delete(handler);
        resolve();
      }, timeoutMs);
      const handler = () => {
        clearTimeout(timer);
        set?.delete(handler);
        resolve();
      };
      set.add(handler);
    });
  }

  /** The person asked for a page, so the browser comes in front of whatever window was there. */
  private async comeForward(): Promise<void> {
    await this.send("Page.bringToFront").catch(() => undefined);
  }


  private async evaluate<T>(expression: string): Promise<T> {
    const res = await this.send<{
      result?: { value?: T };
      exceptionDetails?: { text?: string };
    }>("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text ?? "Runtime.evaluate failed");
    }
    return res.result?.value as T;
  }

  private async getCurrentUrl(): Promise<string> {
    return (await this.evaluate<string>("window.location.href")) ?? "";
  }

  /** Address of the page the assistant's browser shows now; never starts a browser. */
  public async openPageUrl(): Promise<string | null> {
    if (!this.transport) return null;
    const url = await Promise.race([this.getCurrentUrl().catch(() => ""), sleep(800).then(() => "")]);
    return /^https?:/i.test(url) && !checkSensitiveUrl(url).blocked ? url : null;
  }

  private async assertSafeCurrentPage(): Promise<string> {
    const url = await this.getCurrentUrl();
    if (url === "about:blank") return url;
    const check = checkSensitiveUrl(url);
    if (check.blocked) {
      throw new Error(check.reason ?? "Blocked sensitive page.");
    }
    return url;
  }

  public async goBack(): Promise<{ navigated: boolean; url: string }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();
    const hist = (await this.send("Page.getNavigationHistory")) as {
      currentIndex?: number;
      entries?: Array<{ id: number; url: string }>;
    };
    const idx = hist.currentIndex ?? 0;
    const entries = hist.entries ?? [];
    if (idx <= 0 || !entries[idx - 1]) {
      return { navigated: false, url: await this.getCurrentUrl() };
    }
    const prev = entries[idx - 1];
    const loaded = this.waitForEvent("Page.loadEventFired", 8000).catch(() => {});
    await this.send("Page.navigateToHistoryEntry", { entryId: prev.id });
    await loaded;
    return { navigated: true, url: await this.getCurrentUrl() };
  }

  public async reload(): Promise<{ reloaded: boolean; url: string }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();
    const loaded = this.waitForEvent("Page.loadEventFired", 8000).catch(() => {});
    await this.send("Page.reload", { ignoreCache: false });
    await loaded;
    return { reloaded: true, url: await this.getCurrentUrl() };
  }

  public async openTab(url = "about:blank"): Promise<{ targetId: string; url: string }> {
    await this.connectOrLaunch();
    const res = (await this.send("Target.createTarget", { url })) as { targetId?: string };
    return { targetId: res.targetId ?? "", url };
  }

  public async closeTab(): Promise<{ closed: boolean }> {
    await this.connectOrLaunch();
    const res = (await this.send("Target.getTargets")) as {
      targetInfos?: Array<{ targetId: string; type: string; url: string }>;
    };
    const pages = (res.targetInfos ?? []).filter((t) => t.type === "page");
    if (pages.length > 1) {
      const currentUrl = await this.getCurrentUrl().catch(() => "");
      const victim = pages.find((p) => p.url === currentUrl) ?? pages[pages.length - 1];
      await this.send("Target.closeTarget", { targetId: victim.targetId });
      return { closed: true };
    }
    // Single tab remaining: navigate to about:blank rather than killing the whole browser process
    await this.send("Page.navigate", { url: "about:blank" });
    return { closed: true };
  }

  public async navigate(url: string): Promise<{ url: string; title: string }> {
    const normalized = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const check = checkSensitiveUrl(normalized);
    if (check.blocked) {
      throw new Error(check.reason ?? "Blocked sensitive URL.");
    }

    await this.connectOrLaunch();
    this.lastSnapshot = [];
    await this.comeForward();
    const loaded = this.waitForEvent("Page.loadEventFired", 15000).catch(() => ({}));
    await this.send("Page.navigate", { url: normalized });
    await loaded;
    await sleep(250);
    // Wait briefly if slow page is still loading DOM
    for (let i = 0; i < 12; i++) {
      const state = await this.evaluate<string>("document.readyState").catch(() => "complete");
      if (state === "complete" || state === "interactive") break;
      await sleep(250);
    }
    this.lastSnapshot = [];

    const info = await this.evaluate<{ url: string; title: string }>(
      "({ url: window.location.href, title: document.title || '' })",
    );
    const postCheck = checkSensitiveUrl(info.url);
    if (postCheck.blocked) {
      throw new Error(postCheck.reason ?? "Redirected to sensitive domain; stopped fail-closed.");
    }
    return info;
  }

  public async snapshot(): Promise<{
    url: string;
    title: string;
    elements: BrowserSnapshotElement[];
  }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();

    const raw = await this.evaluate<{
      url: string;
      title: string;
      metrics: WindowMetrics;
      elements: Array<{
        id: number;
        tag: string;
        role: string;
        label: string;
        selector: string;
        type?: string;
        name?: string;
        elId?: string;
        autocomplete?: string;
        isPassword: boolean;
        viewportBbox: BoundingBox;
      }>;
    }>(SNAPSHOT_SCRIPT);

    const elements: BrowserSnapshotElement[] = raw.elements.map((el) => {
      const isPassword =
        el.isPassword ||
        isPasswordFieldDescriptor({
          tag: el.tag,
          type: el.type,
          name: el.name,
          id: el.elId,
          autocomplete: el.autocomplete,
          label: el.label,
        });
      return {
        id: el.id,
        tag: el.tag,
        role: el.role,
        label: isPassword ? "[Protected password field]" : el.label,
        selector: el.selector,
        type: el.type,
        isPassword,
        viewportBbox: el.viewportBbox,
        bbox: viewportToScreenBbox(el.viewportBbox, raw.metrics, this.displayScaleFor(raw.metrics)),
      };
    });

    this.lastSnapshot = elements;
    return { url: raw.url, title: raw.title, elements };
  }

  private async resolveTargetElement(target: string | number): Promise<{
    selector: string;
    label: string;
    tag: string;
    isPassword: boolean;
    viewportBbox: BoundingBox;
    bbox: BoundingBox;
    radius: number;
  }> {
    let selector: string;
    let fallbackLabel = String(target);

    const numericId = typeof target === "number" ? target : /^\d+$/.test(target.trim()) ? Number(target.trim()) : null;
    if (numericId !== null) {
      const match = this.lastSnapshot.find((e) => e.id === numericId);
      if (!match) {
        throw new Error(`Snapshot element #${numericId} not found. Run browser_snapshot first.`);
      }
      if (match.isPassword) {
        throw new Error("Blocked (fail-closed): cannot interact with password or 2FA fields.");
      }
      selector = match.selector;
      fallbackLabel = match.label;
    } else {
      selector = String(target).trim();
    }

    const resolved = await this.evaluate<{
      found: boolean;
      tag: string;
      type: string;
      name: string;
      id: string;
      autocomplete: string;
      label: string;
      viewportBbox: BoundingBox;
      metrics: WindowMetrics;
      radius: number;
    }>(`(() => {
      const found = (${DEEP_QUERY_FN})(${JSON.stringify(selector)});
      if (!found) return { found: false };
      const el = found.el;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      window.__sdTarget = found;
      const m = (${MEASURE_FN})(found);
      const rawLabel = (
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        el.getAttribute('title') ||
        el.innerText ||
        el.textContent ||
        el.getAttribute('name') ||
        el.id ||
        el.tagName.toLowerCase()
      ).replace(/\\s+/g, ' ').trim().slice(0, 64);
      return {
        found: true,
        tag: el.tagName.toLowerCase(),
        type: (el.getAttribute('type') || '').toLowerCase(),
        name: el.getAttribute('name') || '',
        id: el.id || '',
        autocomplete: el.getAttribute('autocomplete') || '',
        label: rawLabel,
        viewportBbox: m.rect,
        metrics: m.metrics,
        radius: m.radius,
      };
    })()`);

    if (!resolved || !resolved.found) {
      throw new Error(`Element not found for target: ${String(target)}. Call browser_snapshot and use the number of the element.`);
    }

    const isPassword = isPasswordFieldDescriptor({
      tag: resolved.tag,
      type: resolved.type,
      name: resolved.name,
      id: resolved.id,
      autocomplete: resolved.autocomplete,
      label: resolved.label,
    });
    if (isPassword) {
      throw new Error("Blocked (fail-closed): cannot click or type into password, PIN, CVV, or 2FA fields.");
    }

    return {
      selector,
      label: resolved.label || fallbackLabel,
      tag: resolved.tag,
      isPassword: false,
      viewportBbox: resolved.viewportBbox,
      bbox: viewportToScreenBbox(resolved.viewportBbox, resolved.metrics, this.displayScaleFor(resolved.metrics)),
      radius: (resolved.radius || 0) * pageZoom(resolved.metrics, this.displayScaleFor(resolved.metrics)),
    };
  }

  /**
   * Read-only inspection of a target element (without clicking or typing),
   * used by the Confirm Guard to gate submit/send/delete/purchase actions.
   */
  public async inspectTarget(target: string | number): Promise<ClickTargetMeta & {
    found: boolean;
    selector: string;
    label: string;
    tag: string;
    type: string;
    isPassword: boolean;
    /** The person can write in it although it is no form field (a message box, an editor). */
    editable?: boolean;
  }> {
    // A click would connect by itself, so connect first: the check must never be skipped.
    if (!this.transport) await this.connectOrLaunch().catch(() => undefined);
    const numericId = typeof target === "number" ? target : /^\d+$/.test(target.trim()) ? Number(target.trim()) : null;
    const known = numericId === null ? undefined : this.lastSnapshot.find((e) => e.id === numericId);
    const sel = known?.selector ?? String(target).trim();
    const missing = { found: false, selector: sel, label: known?.label ?? sel, tag: "", type: "", isPassword: false };
    if (!this.transport || (numericId !== null && !known)) return missing;

    // Read the page as it is now, and the control that really receives the click.
    const resolved = await this.evaluate<{
      found: boolean;
      tag: string;
      type: string;
      name: string;
      id: string;
      autocomplete: string;
      label: string;
      role: string;
      href: string;
      submits: boolean;
      texts: string[];
      editable: boolean;
    }>(`(() => {
      const found = (${DEEP_QUERY_FN})(${JSON.stringify(sel)});
      if (!found) return { found: false };
      const hit = found.el;
      const lab = hit.closest('label');
      const el = hit.closest('a[href], button, input, textarea, select, summary, option, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [contenteditable="true"]')
        || (lab && lab.control) || hit;
      const tidy = (t) => String(t || '').replace(/\\s+/g, ' ').trim();
      const tag = el.tagName.toLowerCase();
      const button = tag === 'button' || (tag === 'input' && ['button', 'submit', 'reset', 'image'].includes(el.type));
      // What a picture-only control is called is often written on the picture inside it.
      const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean)
        .map((id) => { const n = document.getElementById(id); return n ? n.textContent : ''; }).join(' ');
      const inside = tag === 'select' || tag === 'textarea' ? [] : Array.from(el.querySelectorAll('img[alt], [aria-label], [title], svg title')).slice(0, 6)
        .map((n) => n.getAttribute('alt') || n.getAttribute('aria-label') || n.getAttribute('title') || n.textContent);
      const names = [el.getAttribute('aria-label'), labelledBy, el.getAttribute('placeholder'), el.getAttribute('title'),
        tag === 'select' || tag === 'textarea' ? '' : (el.innerText || el.textContent), button ? el.value || el.getAttribute('alt') : '', ...inside]
        .map(tidy).filter(Boolean);
      const script = el.onclick || el.hasAttribute('onclick') || Array.from(el.attributes).some((a) => /^data-(?:method|confirm|action|turbo-method)$/.test(a.name));
      const raw = el.getAttribute('href') || '';
      return {
        found: true,
        tag,
        type: (el.getAttribute('type') || '').toLowerCase(),
        name: el.getAttribute('name') || '',
        id: el.id || '',
        autocomplete: el.getAttribute('autocomplete') || '',
        label: (names[0] || el.getAttribute('name') || el.id || '').slice(0, 80),
        editable: Boolean(el.isContentEditable),
        role: (el.getAttribute('role') || (el.isContentEditable ? 'textbox' : '')).toLowerCase(),
        href: tag === 'a' && raw && !raw.startsWith('#') && !script ? String(el.href) : '',
        submits: Boolean(button && el.form && (el.type === 'submit' || el.type === 'image')),
        texts: names.slice(1).map((t) => t.slice(0, 200)),
      };
    })()`).catch(() => null);

    if (!resolved?.found) return missing;
    const isPassword = Boolean(known?.isPassword) || isPasswordFieldDescriptor({
      tag: resolved.tag,
      type: resolved.type,
      name: resolved.name,
      id: resolved.id,
      autocomplete: resolved.autocomplete,
      label: resolved.label,
    });
    return {
      found: true,
      selector: sel,
      label: isPassword ? "[Protected sensitive field]" : resolved.label,
      tag: resolved.tag,
      type: resolved.type,
      isPassword,
      role: resolved.role,
      href: resolved.href,
      submits: resolved.submits,
      texts: isPassword ? [] : resolved.texts,
      editable: Boolean(resolved.editable),
    };
  }

  /**
   * What pressing Enter in a field would do: the button it triggers, or null when it only
   * searches or adds nothing to send. Used to confirm before Enter submits a form or message.
   */
  public async inspectEnter(
    target: string | number,
  ): Promise<{ selector: string; label: string; tag: string; type: string } | null> {
    const { selector, found: present } = await this.inspectTarget(target);
    const unsure = { selector: "", label: String(target), tag: "button", type: "submit" };
    if (!present) return unsure;
    return this.evaluate<{ selector: string; label: string; tag: string; type: string } | null>(`(() => {
      const found = (${DEEP_QUERY_FN})(${JSON.stringify(selector)});
      if (!found) return { selector: '', label: 'Enter', tag: 'button', type: 'submit' };
      const el = found.el, form = el.form || el.closest('form');
      const button = form && Array.from(form.elements).find((b) => b.type === 'submit' || b.type === 'image');
      const label = button ? (button.getAttribute('aria-label') || button.innerText || button.value || '').replace(/\\s+/g, ' ').trim().slice(0, 80) : '';
      const role = el.getAttribute('role') || '';
      if (el.type === 'search' || el.name === 'q' || /^(searchbox|combobox)$/.test(role) || el.getAttribute('enterkeyhint') === 'search' || (form && form.getAttribute('role') === 'search')) return null;
      const message = el.tagName === 'TEXTAREA' || el.isContentEditable;
      const hints = [el.name, el.getAttribute('aria-label'), el.getAttribute('placeholder'), label].join(' ');
      if (!message && new RegExp(${JSON.stringify(SEARCH_PATTERN)}, 'iu').test(hints)) return null;
      return { selector: '', label: label || (message ? 'Send' : 'Submit'), tag: 'button', type: 'submit' };
    })()`).catch(() => unsure);
  }

  /**
   * Read-only target highlight for Dry Run mode: resolves and highlights the
   * target element without performing any click, focus, or typing.
   */
  public async highlightTargetOnly(
    target: string | number,
    actionLabel = "Dry run target",
  ): Promise<{ label: string; selector: string; highlighted: boolean; bbox: BoundingBox }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();
    const el = await this.resolveTargetElement(target);
    this.onTargetHighlight?.({
      ...el.bbox,
      radius: el.radius,
      actionLabel: `${actionLabel}: "${el.label}"`,
      state: "thinking",
      elementTag: el.tag,
      timestamp: Date.now(),
    });
    return {
      label: el.label,
      selector: el.selector,
      highlighted: true,
      bbox: el.bbox,
    };
  }

  public async click(target: string | number): Promise<{
    clicked: boolean;
    label: string;
    selector: string;
    bbox: BoundingBox;
  }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();

    const el = await this.resolveTargetElement(target);

    this.onTargetHighlight?.({
      ...el.bbox,
      radius: el.radius,
      actionLabel: `Clicking "${el.label}"`,
      state: "acting",
      elementTag: el.tag,
      timestamp: Date.now(),
    });
    await this.startTracking(`Clicking "${el.label}"`, el.tag);

    if (this.actionDelayMs > 0) {
      await sleep(this.actionDelayMs);
    }

    const cx = el.viewportBbox.x + el.viewportBbox.width / 2;
    const cy = el.viewportBbox.y + el.viewportBbox.height / 2;

    // A check that the visitor is a human is for the person, never for SayDone.
    const onCheck = await this.evaluate<boolean>(
      `(() => { const e = document.elementFromPoint(${cx}, ${cy}); return Boolean(e && e.closest(${JSON.stringify(HUMAN_CHECK_SELECTOR)})); })()`,
    ).catch(() => false);
    if (onCheck) {
      await this.finishTracking();
      throw new Error("This is a check that the visitor is a human. SayDone does not pass such checks: ask the user to do it themselves and then say \"continue\".");
    }

    await this.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: cx,
      y: cy,
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: cx,
      y: cy,
      button: "left",
      clickCount: 1,
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: cx,
      y: cy,
      button: "left",
      clickCount: 1,
    });

    await this.finishTracking();
    return { clicked: true, label: el.label, selector: el.selector, bbox: el.bbox };
  }

  public async type(
    target: string | number,
    text: string,
    pressEnter = false,
  ): Promise<{
    typed: boolean;
    label: string;
    length: number;
    pressedEnter: boolean;
    bbox: BoundingBox;
  }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();

    const el = await this.resolveTargetElement(target);

    this.onTargetHighlight?.({
      ...el.bbox,
      radius: el.radius,
      actionLabel: `Typing into "${el.label}"`,
      state: "acting",
      elementTag: el.tag,
      timestamp: Date.now(),
    });
    await this.startTracking(`Typing into "${el.label}"`, el.tag);

    if (this.actionDelayMs > 0) {
      await sleep(this.actionDelayMs);
    }

    const cx = el.viewportBbox.x + el.viewportBbox.width / 2;
    const cy = el.viewportBbox.y + el.viewportBbox.height / 2;

    // Typing starts with a click, and a check that the visitor is a human is never for SayDone.
    const onCheck = await this.evaluate<boolean>(
      `(() => { const e = document.elementFromPoint(${cx}, ${cy}); return Boolean(e && e.closest(${JSON.stringify(HUMAN_CHECK_SELECTOR)})); })()`,
    ).catch(() => false);
    if (onCheck) {
      await this.finishTracking();
      throw new Error("This is a check that the visitor is a human. SayDone does not pass such checks: ask the user to do it themselves and then say \"continue\".");
    }

    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: cx,
      y: cy,
      button: "left",
      clickCount: 1,
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: cx,
      y: cy,
      button: "left",
      clickCount: 1,
    });

    // Type smoothly character by character when actionDelayMs > 0 so visual demos look natural
    if (this.actionDelayMs > 0 && text.length <= 64) {
      for (const ch of text) {
        await this.send("Input.insertText", { text: ch });
        await sleep(38);
      }
    } else {
      await this.send("Input.insertText", { text });
    }

    if (pressEnter) {
      await sleep(120);
      await this.send("Input.dispatchKeyEvent", {
        type: "rawKeyDown",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
      });
      await this.send("Input.dispatchKeyEvent", {
        type: "char",
        text: "\r",
        unmodifiedText: "\r",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
      });
      await this.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
      });
    }

    await this.finishTracking();
    return {
      typed: true,
      label: el.label,
      length: text.length,
      pressedEnter: Boolean(pressEnter),
      bbox: el.bbox,
    };
  }

  /** Lists every field of the page's forms with its label, current value and choices. */
  public async readForm(): Promise<{ url: string; fields: PageFormField[] }> {
    await this.connectOrLaunch();
    const url = await this.assertSafeCurrentPage();
    const raw = await this.evaluate<RawPageFormField[]>(READ_FORM_SCRIPT);
    const fields = raw.map(({ inputType, name, id, autocomplete, ...field }): PageFormField => {
      if (isPasswordFieldDescriptor({ type: inputType, name, id, autocomplete, label: field.label })) {
        return { field: field.field, label: field.label, type: field.type, value: "", required: field.required, protected: true };
      }
      return field.type === "checkbox" && isConsentLabel(field.label) ? { ...field, userDecision: true } : field;
    });
    return { url, fields };
  }

  /** Fills many fields at once and reports what the page really kept. Never submits. */
  public async fillForm(
    entries: PageFormFillEntry[],
    signal?: AbortSignal,
  ): Promise<{ submitted: false; results: PageFormFillResult[]; stillEmptyRequired: string[] }> {
    const { fields } = await this.readForm();
    const results: PageFormFillResult[] = [];
    for (const entry of entries) {
      if (signal?.aborted) throw new Error("Aborted by user stop.");
      const { field, ambiguous } = matchFormField(fields, entry.field);
      const base = { field: entry.field, label: field?.label ?? String(entry.field) };
      if (!field) {
        results.push(ambiguous ? { ...base, status: "ambiguous", options: ambiguous } : { ...base, status: "not_found" });
      } else if (field.protected) {
        results.push({ ...base, status: "protected" });
      } else if (field.userDecision) {
        results.push({ ...base, status: "needs_user" });
      } else {
        const done = await this.evaluate<Omit<PageFormFillResult, "field" | "label">>(fillFieldScript(field.field, entry.value));
        results.push({ ...base, ...done });
      }
    }
    const after = await this.readForm();
    return {
      submitted: false,
      results,
      stillEmptyRequired: after.fields
        .filter((f) => f.required && !f.protected && (f.value === "" || (f.type === "checkbox" && f.value === "no")))
        .map((f) => f.label),
    };
  }

  public async scroll(
    direction: "down" | "up" | "left" | "right" | "top" | "bottom" = "down",
    amount = 480,
  ): Promise<{
    scrolled: boolean;
    direction: string;
    amount: number;
    scrollY: number;
    scrollHeight: number;
  }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();

    const metrics = await this.evaluate<WindowMetrics>(`({
      screenX: window.screenX || window.screenLeft || 0,
      screenY: window.screenY || window.screenTop || 0,
      outerWidth: window.outerWidth || window.innerWidth || 1280,
      outerHeight: window.outerHeight || window.innerHeight || 720,
      innerWidth: window.innerWidth || 1280,
      innerHeight: window.innerHeight || 720,
          devicePixelRatio: window.devicePixelRatio || 1,
    })`);

    const centerBox = viewportToScreenBbox(
      {
        x: Math.round(metrics.innerWidth * 0.35),
        y: Math.round(metrics.innerHeight * 0.42),
        width: Math.round(metrics.innerWidth * 0.3),
        height: 44,
      },
      metrics,
    );

    this.onTargetHighlight?.({
      ...centerBox,
      actionLabel: `Scrolling ${direction}`,
      state: "acting",
      elementTag: "page",
      hidden: true,
      timestamp: Date.now(),
    });

    await this.evaluate(`(() => {
      const dir = ${JSON.stringify(direction)};
      const amt = ${JSON.stringify(amount)};
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (dir === 'bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      else if (dir === 'up') window.scrollBy({ top: -amt, behavior: 'smooth' });
      else if (dir === 'left') window.scrollBy({ left: -amt, behavior: 'smooth' });
      else if (dir === 'right') window.scrollBy({ left: amt, behavior: 'smooth' });
      else window.scrollBy({ top: amt, behavior: 'smooth' });
    })()`);

    await sleep(Math.max(450, this.actionDelayMs));

    const result = await this.evaluate<{ scrollY: number; scrollHeight: number }>(`({
      scrollY: Math.round(window.scrollY),
      scrollHeight: document.body.scrollHeight
    })`);

    return {
      scrolled: true,
      direction,
      amount,
      scrollY: result.scrollY,
      scrollHeight: result.scrollHeight,
    };
  }

  /** Names a check that the visitor is a human on the open page, or null. Never throws. */
  public async humanCheck(): Promise<string | null> {
    try {
      return findHumanCheck(await this.evaluate<HumanCheckFacts>(HUMAN_CHECK_FACTS_JS));
    } catch {
      return null;
    }
  }

  public async readPage(): Promise<{
    url: string;
    title: string;
    headings: string[];
    text: string;
  }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();

    const data = await this.evaluate<{
      url: string;
      title: string;
      headings: string[];
      text: string;
      metrics: WindowMetrics;
    }>(`(() => {
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .map((h) => (h.innerText || h.textContent || '').replace(/\\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 15);
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll('script, style, noscript, svg, input, textarea, select').forEach((n) => n.remove());
      const text = (clone.innerText || clone.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 6000);
      return {
        url: window.location.href,
        title: document.title || '',
        headings,
        text,
        metrics: {
          screenX: window.screenX || window.screenLeft || 0,
          screenY: window.screenY || window.screenTop || 0,
          outerWidth: window.outerWidth || window.innerWidth || 1280,
          outerHeight: window.outerHeight || window.innerHeight || 720,
          innerWidth: window.innerWidth || 1280,
          innerHeight: window.innerHeight || 720,
          devicePixelRatio: window.devicePixelRatio || 1,
        },
      };
    })()`);

    const topBox = viewportToScreenBbox(
      {
        x: Math.round(data.metrics.innerWidth * 0.2),
        y: 36,
        width: Math.round(data.metrics.innerWidth * 0.6),
        height: 48,
      },
      data.metrics,
    );

    this.onTargetHighlight?.({
      ...topBox,
      actionLabel: `Reading "${(data.title || "page").slice(0, 36)}"`,
      state: "thinking",
      elementTag: "document",
      // The whole page is meant, so a frame around a part of it would mislead.
      hidden: true,
      timestamp: Date.now(),
    });

    return {
      url: data.url,
      title: data.title,
      headings: data.headings,
      text: data.text,
    };
  }

  private pageLink(): PageLink {
    return {
      send: (method, params) => this.send(method, params),
      evaluate: (expression) => this.evaluate(expression),
      on: (event, listener) => {
        const set = this.eventListeners.get(event) ?? new Set();
        this.eventListeners.set(event, set);
        set.add(listener);
        return () => set.delete(listener);
      },
      tabs: async () => {
        const res = await fetch(`http://127.0.0.1:${this.port}/json/list`, { signal: AbortSignal.timeout(2000) });
        return ((await res.json()) as CdpTargetInfo[]).filter((t) => t.type === "page").map((t) => t.url);
      },
      click: (target) => this.click(target),
      finder: DEEP_QUERY_FN,
    };
  }

  private selectorFor(target: string | number | undefined): string | undefined {
    if (target === undefined || String(target).trim() === "") return undefined;
    const id = String(target).trim();
    if (!/^\d+$/.test(id)) return id;
    const known = this.lastSnapshot.find((e) => e.id === Number(id));
    if (!known) throw new Error(`Snapshot element #${id} not found. Run browser_snapshot first.`);
    return known.selector;
  }

  /** Saves the file behind a link, button or video of the page, or at an address, into `folder`. */
  public async download(what: { target?: string | number; url?: string }, folder: string, signal?: AbortSignal): Promise<SavedFile> {
    if (what.url) {
      const check = checkSensitiveUrl(what.url);
      if (check.blocked) throw new Error(check.reason ?? "Blocked sensitive URL.");
    }
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();
    return downloadFile(this.pageLink(), { ...what, selector: this.selectorFor(what.target) }, folder, { signal });
  }

  /** Attaches files from this computer to the page. Without `target` the page must have exactly one place for files. */
  public async attach(target: string | number | undefined, files: string[], signal?: AbortSignal): ReturnType<typeof attachFiles> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();
    return attachFiles(this.pageLink(), { target, selector: this.selectorFor(target) }, files, { signal });
  }

  /** Saves a picture of the open page as the page already has it, without asking the site for it again. */
  public async saveImage(target: string | undefined, folder: string): Promise<{ path: string; width: number; height: number; description: string }> {
    await this.connectOrLaunch();
    await this.assertSafeCurrentPage();
    const wanted = (target ?? "").trim();
    const known = /^\d+$/.test(wanted) ? this.lastSnapshot.find((e) => e.id === Number(wanted)) : undefined;
    const found = await this.evaluate<{ url: string; alt: string; width: number; height: number } | null>(`(() => {
      const wanted = ${JSON.stringify(known?.selector ?? wanted)};
      const plain = (t) => String(t || '').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim();
      const shown = (img) => {
        const r = img.getBoundingClientRect();
        const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
        const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
        return w > 0 && h > 0 ? w * h : 0;
      };
      const all = Array.from(document.images).filter((i) => i.currentSrc && i.naturalWidth > 32);
      let img = null;
      if (wanted) {
        let el = null;
        try { el = document.querySelector(wanted); } catch (e) {}
        img = el && (el.tagName === 'IMG' ? el : el.querySelector('img'));
        if (!img) {
          const words = plain(wanted).split(' ').filter((w) => w.length > 2);
          const score = (i) => {
            const about = plain([i.alt, i.title, i.closest('a, figure, [aria-label]')?.getAttribute('aria-label'), i.closest('figure')?.innerText].join(' '));
            return words.filter((w) => about.includes(w)).length;
          };
          const best = all.map((i) => [score(i), shown(i), i]).filter((s) => words.length && s[0] >= Math.ceil(words.length * 0.6)).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0];
          img = best ? best[2] : null;
        }
      } else {
        img = all.sort((a, b) => shown(b) - shown(a))[0] || null;
        if (img && !shown(img)) img = null;
      }
      return img ? { url: img.currentSrc, alt: img.alt || '', width: img.naturalWidth, height: img.naturalHeight } : null;
    })()`);
    if (!found) throw new Error(wanted ? `No picture matches "${wanted}" on this page. Nothing was saved.` : "There is no picture on the screen of this page. Nothing was saved.");

    let data: Buffer;
    const inline = found.url.match(/^data:[^,]*;base64,(.+)$/s);
    if (inline) data = Buffer.from(inline[1], "base64");
    else {
      const tree = await this.send<{ frameTree: { frame: { id: string } } }>("Page.getFrameTree");
      const kept = await this.send<{ content: string; base64Encoded: boolean }>("Page.getResourceContent", {
        frameId: tree.frameTree.frame.id,
        url: found.url,
      }).catch(() => null);
      data = kept
        ? Buffer.from(kept.content, kept.base64Encoded ? "base64" : "utf8")
        : Buffer.from(
            await this.evaluate<string>(`fetch(${JSON.stringify(found.url)}).then((r) => r.blob()).then((b) => new Promise((done) => {
              const f = new FileReader(); f.onload = () => done(String(f.result).split(',')[1] || ''); f.readAsDataURL(b);
            }))`),
            "base64",
          );
    }
    const ext = imageType(data);
    if (!ext) throw new Error("The page did not give this picture as a normal image file. Nothing was saved.");
    const name = (found.alt || "picture").replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 50) || "picture";
    await fs.promises.mkdir(folder, { recursive: true });
    for (let i = 1; ; i++) {
      const file = path.join(folder, `${name}${i > 1 ? ` ${i}` : ""}.${ext}`);
      try {
        await fs.promises.writeFile(file, data, { flag: "wx" });
        return { path: file, width: found.width, height: found.height, description: found.alt };
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST" || i > 200) throw err;
      }
    }
  }

  private displayScaleFor(m: WindowMetrics): number {
    const s = this.getDisplayScale?.(m.screenX, m.screenY);
    return s && s > 0 ? s : 1;
  }

  /** Turn one live tracker sample into an outline update, or a hide when bounds can't be trusted. */
  public handleTrackSample(sample: TrackSample): TargetHighlightPayload | null {
    if (!this.tracking) return null;
    this.tracking.lastAt = Date.now();
    const blocked = !sample.href || (sample.href !== "about:blank" && checkSensitiveUrl(sample.href).blocked);
    if (blocked) {
      this.stopTrackingNow();
      this.onTargetClear?.();
      return null;
    }
    const vis = outlineVisibility({
      rect: sample.connected ? sample.rect : null,
      visibleRect: sample.visibleRect,
      viewport: { width: sample.metrics?.innerWidth ?? 0, height: sample.metrics?.innerHeight ?? 0 },
      connected: sample.connected,
    });
    const scale = sample.metrics ? this.displayScaleFor(sample.metrics) : 1;
    const base = sample.rect && sample.metrics ? toScreenRect(sample.rect, sample.metrics, scale) : { x: 0, y: 0, width: 0, height: 0 };
    const payload: TargetHighlightPayload = {
      ...base,
      radius: (sample.radius ?? 0) * (sample.metrics ? pageZoom(sample.metrics, scale) : 1),
      actionLabel: this.tracking.label,
      state: "acting",
      elementTag: this.tracking.tag,
      timestamp: Date.now(),
      tracking: true,
      hidden: !vis.show,
      hideReason: vis.show ? undefined : vis.reason,
    };
    this.onTargetHighlight?.(payload);
    return payload;
  }

  /** Test hook: mark a target as being tracked without a browser. */
  public beginTrackingForTest(label: string, tag = "input"): void {
    this.tracking = { label, tag, lastAt: Date.now(), timer: null };
  }

  private async startTracking(label: string, tag: string): Promise<void> {
    this.stopTrackingNow();
    this.tracking = { label, tag, lastAt: Date.now(), timer: null };
    if (!this.bindingReady) {
      await this.send("Runtime.addBinding", { name: "__sdTrackReport" });
      const set = new Set<(p: Record<string, unknown>) => void>();
      set.add((p) => {
        if (p.name !== "__sdTrackReport") return;
        try {
          this.handleTrackSample(JSON.parse(String(p.payload)) as TrackSample);
        } catch {
          // ignore malformed sample
        }
      });
      this.persistent.set("Runtime.bindingCalled", set);
      this.bindingReady = true;
    }
    await this.evaluate("(" + TRACKER_FN + ")(" + MEASURE_FN + ")");
    // Stale guard: no sample for 600ms (navigation, frozen tab) -> hide; never draw a guess.
    this.tracking.timer = setInterval(() => {
      if (this.tracking && Date.now() - this.tracking.lastAt > 600) {
        this.onTargetHighlight?.({ x: 0, y: 0, width: 0, height: 0, actionLabel: this.tracking.label, state: "acting", tracking: true, hidden: true, hideReason: "stale" });
      }
    }, 300);
  }

  private stopTrackingNow(): void {
    if (this.tracking?.timer) clearInterval(this.tracking.timer);
    this.tracking = null;
    if (this.transport) {
      void this.send("Runtime.evaluate", { expression: "window.__sdTrackStop && window.__sdTrackStop()" }).catch(() => {});
    }
  }

  private async finishTracking(): Promise<void> {
    if (this.trackingLingerMs > 0) await sleep(this.trackingLingerMs);
    this.stopTrackingNow();
  }

  public clearHighlight(): void {
    this.stopTrackingNow();
    this.onTargetClear?.();
  }

  public abortCurrentAction(): void {
    this.clearHighlight();
  }

  public async releaseModifierKeys(): Promise<string[]> {
    if (!this.transport) return [];
    const mods = [
      { key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 },
      { key: "Control", code: "ControlLeft", windowsVirtualKeyCode: 17 },
      { key: "Alt", code: "AltLeft", windowsVirtualKeyCode: 18 },
      { key: "Meta", code: "MetaLeft", windowsVirtualKeyCode: 91 },
    ];
    // A hidden page may never answer, and the stop command must not wait for it.
    const released: string[] = [];
    const all = Promise.all(
      mods.map((m) =>
        this.send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key: m.key,
          code: m.code,
          windowsVirtualKeyCode: m.windowsVirtualKeyCode,
          modifiers: 0,
        }).then(() => released.push(m.key), () => undefined),
      ),
    );
    await Promise.race([all, new Promise((resolve) => setTimeout(resolve, 500))]);
    return [...released];
  }

  public getProfileDir(): string {
    return this.userDataDir;
  }

  /**
   * Closes any SayDone-managed browser session and wipes SayDone's isolated
   * Chrome profile directory, recreating it empty with owner-only (0700) permissions.
   */
  public async clearBrowserData(): Promise<{ ok: boolean; profileDir: string }> {
    await this.close();
    await sleep(300);
    fs.rmSync(this.userDataDir, { recursive: true, force: true });
    fs.mkdirSync(this.userDataDir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      try {
        fs.chmodSync(this.userDataDir, 0o700);
      } catch {
        // ignore
      }
    }
    return { ok: true, profileDir: this.userDataDir };
  }

  public async close(): Promise<void> {
    this.stopTrackingNow();
    this.onTargetClear?.();
    if (this.transport) {
      if (this.spawnedProcess) {
        await Promise.race([
          this.send("Browser.close").catch(() => {}),
          sleep(600),
        ]);
      }
      try {
        this.transport.close();
      } catch {
        // ignore
      }
      this.transport = null;
    }
    if (this.spawnedProcess) {
      const proc = this.spawnedProcess;
      this.spawnedProcess = null;
      await new Promise<void>((resolve) => {
        if (proc.exitCode !== null) return resolve();
        const timer = setTimeout(() => {
          try {
            proc.kill("SIGTERM");
          } catch {
            // ignore
          }
          resolve();
        }, 1200);
        proc.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
}

import { spawn, type ChildProcess } from "node:child_process";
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
    ac === "cc-csc" ||
    ac === "cc-number"
  ) {
    return true;
  }

  const combined = `${el.name ?? ""} ${el.id ?? ""} ${el.label ?? ""}`.toLowerCase();
  if (/(?:^|[^a-z0-9])(password|passwd|passcode|pin|cvv|cvc|otp|totp|2fa|seed[\s_-]*phrase|private[\s_-]*key)(?:$|[^a-z0-9])/i.test(combined)) {
    return true;
  }

  return false;
}

/**
 * Convert a viewport-relative DOMRect to desktop screen-space coordinates
 * for the Orbit Core Target Follower overlay.
 */
export function viewportToScreenBbox(
  viewportRect: BoundingBox,
  metrics: WindowMetrics,
): BoundingBox {
  const chromeLeft = Math.max(0, Math.round((metrics.outerWidth - metrics.innerWidth) / 2));
  const chromeTop = Math.max(0, Math.round(metrics.outerHeight - metrics.innerHeight));
  return {
    x: Math.round(metrics.screenX + chromeLeft + viewportRect.x),
    y: Math.round(metrics.screenY + chromeTop + viewportRect.y),
    width: Math.max(1, Math.round(viewportRect.width)),
    height: Math.max(1, Math.round(viewportRect.height)),
  };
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

  private transport: CdpTransport | null = null;
  private spawnedProcess: ChildProcess | null = null;
  private nextMsgId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private eventListeners = new Map<string, Set<(params: Record<string, unknown>) => void>>();
  private lastSnapshot: BrowserSnapshotElement[] = [];
  private activeBrowserName: string = "Chromium";

  constructor(options?: CdpEngineOptions) {
    this.port = options?.port ?? 9222;
    this.preferredBrowser = options?.preferredBrowser;
    this.headless = options?.headless ?? false;
    this.userDataDir =
      options?.userDataDir ?? path.join(os.tmpdir(), `saydone-cdp-profile-${this.port}`);
    this.actionDelayMs = options?.actionDelayMs ?? 360;
    this.windowBounds = options?.windowBounds ?? { x: 0, y: 0, width: 1280, height: 720 };
    this.onTargetHighlight = options?.onTargetHighlight;
    this.onTargetClear = options?.onTargetClear;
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

      this.spawnedProcess = spawn(browser.executablePath, args, {
        stdio: "ignore",
        detached: false,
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

  private async assertSafeCurrentPage(): Promise<string> {
    const url = await this.getCurrentUrl();
    if (url === "about:blank") return url;
    const check = checkSensitiveUrl(url);
    if (check.blocked) {
      throw new Error(check.reason ?? "Blocked sensitive page.");
    }
    return url;
  }

  public async navigate(url: string): Promise<{ url: string; title: string }> {
    const normalized = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const check = checkSensitiveUrl(normalized);
    if (check.blocked) {
      throw new Error(check.reason ?? "Blocked sensitive URL.");
    }

    await this.connectOrLaunch();
    const loaded = this.waitForEvent("Page.loadEventFired", 12000);
    await this.send("Page.navigate", { url: normalized });
    await loaded;
    await sleep(250);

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
        bbox: viewportToScreenBbox(el.viewportBbox, raw.metrics),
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
    }>(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { found: false };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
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
        viewportBbox: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
        metrics: {
          screenX: window.screenX || window.screenLeft || 0,
          screenY: window.screenY || window.screenTop || 0,
          outerWidth: window.outerWidth || vw,
          outerHeight: window.outerHeight || vh,
          innerWidth: vw,
          innerHeight: vh,
        },
      };
    })()`);

    if (!resolved || !resolved.found) {
      throw new Error(`Element not found for target: ${String(target)}`);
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
      bbox: viewportToScreenBbox(resolved.viewportBbox, resolved.metrics),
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
      actionLabel: `Clicking "${el.label}"`,
      state: "acting",
      elementTag: el.tag,
      timestamp: Date.now(),
    });

    if (this.actionDelayMs > 0) {
      await sleep(this.actionDelayMs);
    }

    const cx = el.viewportBbox.x + el.viewportBbox.width / 2;
    const cy = el.viewportBbox.y + el.viewportBbox.height / 2;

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
      actionLabel: `Typing into "${el.label}"`,
      state: "acting",
      elementTag: el.tag,
      timestamp: Date.now(),
    });

    if (this.actionDelayMs > 0) {
      await sleep(this.actionDelayMs);
    }

    const cx = el.viewportBbox.x + el.viewportBbox.width / 2;
    const cy = el.viewportBbox.y + el.viewportBbox.height / 2;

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
        type: "keyDown",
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

    return {
      typed: true,
      label: el.label,
      length: text.length,
      pressedEnter: Boolean(pressEnter),
      bbox: el.bbox,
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
      timestamp: Date.now(),
    });

    const result = await this.evaluate<{ scrollY: number; scrollHeight: number }>(`(() => {
      const dir = ${JSON.stringify(direction)};
      const amt = ${JSON.stringify(amount)};
      if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (dir === 'bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      else if (dir === 'up') window.scrollBy({ top: -amt, behavior: 'smooth' });
      else if (dir === 'left') window.scrollBy({ left: -amt, behavior: 'smooth' });
      else if (dir === 'right') window.scrollBy({ left: amt, behavior: 'smooth' });
      else window.scrollBy({ top: amt, behavior: 'smooth' });
      return { scrollY: Math.round(window.scrollY), scrollHeight: document.body.scrollHeight };
    })()`);

    if (this.actionDelayMs > 0) {
      await sleep(this.actionDelayMs);
    }

    return {
      scrolled: true,
      direction,
      amount,
      scrollY: result.scrollY,
      scrollHeight: result.scrollHeight,
    };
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
      clone.querySelectorAll('script, style, noscript, svg, input[type="password"]').forEach((n) => n.remove());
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
      timestamp: Date.now(),
    });

    return {
      url: data.url,
      title: data.title,
      headings: data.headings,
      text: data.text,
    };
  }

  public clearHighlight(): void {
    this.onTargetClear?.();
  }

  public async close(): Promise<void> {
    this.onTargetClear?.();
    if (this.transport) {
      try {
        this.transport.close();
      } catch {
        // ignore
      }
      this.transport = null;
    }
    if (this.spawnedProcess) {
      try {
        this.spawnedProcess.kill("SIGTERM");
      } catch {
        // ignore
      }
      this.spawnedProcess = null;
    }
  }
}

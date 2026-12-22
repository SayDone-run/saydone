import { describe, expect, it } from "vitest";
import {
  checkSensitiveUrl,
  detectChromiumBrowsers,
  findFirstAvailableBrowser,
  isPasswordFieldDescriptor,
  viewportToScreenBbox,
} from "../src/main/browser/cdpEngine";
import { NativeOsEngine, resolveActionTier } from "../src/main/os/engine";

describe("Multi-Browser CDP Engine", () => {
  it("blocks banking, crypto, password-manager, 2FA, checkout, and non-http URLs fail-closed", () => {
    const blockedUrls = [
      "https://secure.chase.com/web/auth/dashboard",
      "https://app.revolut.com/home",
      "https://www.binance.com/en/my/wallet",
      "https://app.uniswap.org/swap",
      "https://my.1password.com/vaults",
      "https://passwords.google.com/",
      "https://example.com/settings/2fa",
      "https://checkout.stripe.com/c/pay/cs_test_123",
      "https://shop.example.com/checkout",
      "chrome://settings/passwords",
      "file:///etc/passwd",
      "javascript:alert(1)",
    ];

    for (const url of blockedUrls) {
      const res = checkSensitiveUrl(url);
      expect(res.blocked, `Expected blocked: ${url}`).toBe(true);
      expect(res.reason).toBeTruthy();
    }

    const allowedUrls = [
      "https://en.wikipedia.org/wiki/Voice_user_interface",
      "https://saydone.run",
      "https://www.youtube.com/results?search_query=orbit",
      "https://github.com/SayDone-run/saydone",
    ];
    for (const url of allowedUrls) {
      expect(checkSensitiveUrl(url).blocked, `Expected allowed: ${url}`).toBe(false);
    }
  });

  it("blocks password, OTP, CVV, and seed-phrase fields fail-closed", () => {
    expect(isPasswordFieldDescriptor({ tag: "input", type: "password" })).toBe(true);
    expect(isPasswordFieldDescriptor({ tag: "input", type: "text", autocomplete: "current-password" })).toBe(true);
    expect(isPasswordFieldDescriptor({ tag: "input", type: "text", autocomplete: "one-time-code" })).toBe(true);
    expect(isPasswordFieldDescriptor({ tag: "input", type: "text", name: "card_cvv" })).toBe(true);
    expect(isPasswordFieldDescriptor({ tag: "input", type: "text", label: "Enter 2FA code" })).toBe(true);

    expect(isPasswordFieldDescriptor({ tag: "input", type: "search", name: "search", label: "Search Wikipedia" })).toBe(false);
    expect(isPasswordFieldDescriptor({ tag: "textarea", name: "post", label: "Write a post" })).toBe(false);
  });

  it("converts viewport DOMRect to screen-space bounding box accounting for browser chrome", () => {
    const screenBox = viewportToScreenBbox(
      { x: 120, y: 80, width: 340, height: 42 },
      {
        screenX: 100,
        screenY: 50,
        outerWidth: 1280,
        outerHeight: 720,
        innerWidth: 1280,
        innerHeight: 632, // 88px browser toolbar height
      },
    );
    expect(screenBox).toEqual({
      x: 220,
      y: 218, // 50 + 88 + 80
      width: 340,
      height: 42,
    });
  });

  it("auto-detects installed Chromium browsers across macOS, Windows, and Linux", () => {
    const macFound = detectChromiumBrowsers("darwin", (p) =>
      p.includes("Arc.app") || p.includes("Brave Browser.app"),
    );
    expect(macFound.map((b) => b.name)).toEqual(["Arc", "Brave"]);

    const linuxFound = detectChromiumBrowsers("linux", (p) =>
      p === "/usr/bin/google-chrome" || p === "/usr/bin/vivaldi",
    );
    expect(linuxFound.map((b) => b.name)).toEqual(["Chrome", "Vivaldi"]);

    const preferred = findFirstAvailableBrowser("Vivaldi", "linux", (p) =>
      p === "/usr/bin/google-chrome" || p === "/usr/bin/vivaldi",
    );
    expect(preferred?.name).toBe("Vivaldi");

    const winFound = detectChromiumBrowsers("win32", (p) => p.includes("msedge.exe"));
    expect(winFound.map((b) => b.name)).toEqual(["Edge"]);
  });

  it("routes CDP browser tools to tier2_fs_browser and blocks sensitive navigation via NativeOsEngine", async () => {
    for (const tool of [
      "browser_navigate",
      "browser_snapshot",
      "browser_click",
      "browser_type",
      "browser_scroll",
      "browser_read_page",
    ]) {
      expect(resolveActionTier(tool, false)).toBe("tier2_fs_browser");
    }

    const engine = new NativeOsEngine();
    const res = await engine.dispatch({
      id: "cdp_block_1",
      tool: "browser_navigate",
      payload: { url: "https://my.1password.com/vaults" },
    });
    expect(res.status).toBe("blocked");
    expect(res.error).toMatch(/Blocked/i);
  });
});

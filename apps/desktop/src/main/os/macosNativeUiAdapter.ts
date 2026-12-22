import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BoundingBox } from "../../shared/types";
import type {
  NativeAdapterAvailability,
  NativeElementTreeResult,
  NativeUiAdapter,
  NativeUiElement,
  NativeWindowInfo,
} from "./nativeUiAdapter";

export type MacOsProcessRunner = (
  file: string,
  args: string[],
  options?: { signal?: AbortSignal; timeoutMs?: number; input?: string },
) => Promise<{ stdout: string; stderr: string }>;

function defaultMacOsProcessRunner(
  file: string,
  args: string[],
  options?: { signal?: AbortSignal; timeoutMs?: number; input?: string },
): Promise<{ stdout: string; stderr: string }> {
  const timeoutMs = options?.timeoutMs ?? 15000;
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new Error("Aborted by user stop."));
      return;
    }

    const child = spawn(file, args, {
      stdio: [options?.input !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onAbort);
    };

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve({ stdout, stderr });
    };

    const onAbort = () => {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
      finish(new Error("Aborted by user stop."));
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
      finish(new Error(`${file} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    options?.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => finish(err));
    child.on("close", (code) => {
      if (code === 0) finish();
      else finish(new Error(stderr.trim() || `${file} exited with code ${code}`));
    });

    if (options?.input !== undefined && child.stdin) {
      child.stdin.write(options.input, "utf8");
      child.stdin.end();
    }
  });
}

// Self-contained Swift helper using Apple's ApplicationServices (AXUIElement), CoreGraphics (CGEvent), and AppKit.
const MACOS_SWIFT_HELPER = String.raw`
import Foundation
import AppKit
import ApplicationServices
import CoreGraphics

func jsonOut(_ obj: Any) {
  if let data = try? JSONSerialization.data(withJSONObject: obj, options: []),
     let str = String(data: data, encoding: .utf8) {
    print(str)
  }
}

func frontmostWindowInfo() -> [String: Any]? {
  guard let app = NSWorkspace.shared.frontmostApplication else { return nil }
  let pid = app.processIdentifier
  let appName = app.localizedName ?? app.bundleIdentifier ?? "Unknown"
  var title = appName
  var bounds: [String: Int] = ["x": 0, "y": 0, "width": 800, "height": 600]
  var winId = String(pid)

  if let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] {
    for w in list {
      guard let wPid = w[kCGWindowOwnerPID as String] as? pid_t, wPid == pid else { continue }
      let layer = w[kCGWindowLayer as String] as? Int ?? 0
      if layer != 0 { continue }
      if let b = w[kCGWindowBounds as String] as? [String: Any] {
        let bx = Int((b["X"] as? Double) ?? 0)
        let by = Int((b["Y"] as? Double) ?? 0)
        let bw = Int((b["Width"] as? Double) ?? 0)
        let bh = Int((b["Height"] as? Double) ?? 0)
        if bw > 20 && bh > 20 {
          bounds = ["x": bx, "y": by, "width": bw, "height": bh]
          if let wn = w[kCGWindowName as String] as? String, !wn.isEmpty { title = wn }
          if let num = w[kCGWindowNumber as String] as? Int { winId = String(num) }
          break
        }
      }
    }
  }

  if AXIsProcessTrusted() {
    let axApp = AXUIElementCreateApplication(pid)
    var fwRef: CFTypeRef?
    if AXUIElementCopyAttributeValue(axApp, kAXFocusedWindowAttribute as CFString, &fwRef) == .success,
       let fw = fwRef {
      var titleRef: CFTypeRef?
      if AXUIElementCopyAttributeValue(fw as! AXUIElement, kAXTitleAttribute as CFString, &titleRef) == .success,
         let axTitle = titleRef as? String, !axTitle.isEmpty {
        title = axTitle
      }
    }
  }

  let scale = Double(NSScreen.main?.backingScaleFactor ?? 1.0)
  return [
    "id": winId,
    "title": title,
    "appName": appName,
    "wmClass": app.bundleIdentifier ?? appName,
    "pid": Int(pid),
    "bounds": bounds,
    "scaleFactor": scale,
    "focused": true,
  ]
}

func listOnScreenWindows() -> [[String: Any]] {
  var items: [[String: Any]] = []
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    return items
  }
  let scale = Double(NSScreen.main?.backingScaleFactor ?? 1.0)
  for w in list {
    let layer = w[kCGWindowLayer as String] as? Int ?? 0
    if layer != 0 { continue }
    guard let owner = w[kCGWindowOwnerName as String] as? String, !owner.isEmpty else { continue }
    let name = (w[kCGWindowName as String] as? String) ?? ""
    guard let b = w[kCGWindowBounds as String] as? [String: Any] else { continue }
    let bw = Int((b["Width"] as? Double) ?? 0)
    let bh = Int((b["Height"] as? Double) ?? 0)
    if bw <= 30 || bh <= 30 { continue }
    let bx = Int((b["X"] as? Double) ?? 0)
    let by = Int((b["Y"] as? Double) ?? 0)
    let pid = w[kCGWindowOwnerPID as String] as? Int ?? 0
    let num = w[kCGWindowNumber as String] as? Int ?? pid
    items.append([
      "id": String(num),
      "title": name.isEmpty ? owner : name,
      "appName": owner,
      "wmClass": owner,
      "pid": pid,
      "bounds": ["x": bx, "y": by, "width": bw, "height": bh],
      "scaleFactor": scale,
    ])
  }
  return items
}

func normAxRole(_ raw: String, _ subrole: String) -> String {
  if raw == "AXSecureTextField" || subrole == "AXSecureTextField" { return "password" }
  switch raw {
  case "AXButton", "AXPopUpButton", "AXMenuButton": return "button"
  case "AXTextField", "AXTextArea", "AXSearchField": return "text"
  case "AXMenuItem": return "menu_item"
  case "AXCheckBox": return "checkbox"
  case "AXRadioButton": return "radio"
  case "AXTab", "AXTabGroup": return "tab"
  case "AXRow", "AXCell": return "list_item"
  case "AXComboBox": return "combobox"
  case "AXLink": return "link"
  case "AXStaticText": return "label"
  default: return raw.replacingOccurrences(of: "AX", with: "").lowercased()
  }
}

func axString(_ el: AXUIElement, _ attr: String) -> String {
  var ref: CFTypeRef?
  if AXUIElementCopyAttributeValue(el, attr as CFString, &ref) == .success, let s = ref as? String {
    return s.trimmingCharacters(in: .whitespacesAndNewlines)
  }
  return ""
}

func axBounds(_ el: AXUIElement) -> [String: Int]? {
  var posRef: CFTypeRef?
  var sizeRef: CFTypeRef?
  guard AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &posRef) == .success,
        AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &sizeRef) == .success else {
    return nil
  }
  var pt = CGPoint.zero
  var sz = CGSize.zero
  guard AXValueGetValue(posRef as! AXValue, .cgPoint, &pt),
        AXValueGetValue(sizeRef as! AXValue, .cgSize, &sz),
        sz.width > 0, sz.height > 0 else {
    return nil
  }
  return ["x": Int(pt.x.rounded()), "y": Int(pt.y.rounded()), "width": Int(sz.width.rounded()), "height": Int(sz.height.rounded())]
}

func postMouseDrag(from: CGPoint, to: CGPoint) {
  let src = CGEventSource(stateID: .hidSystemState)
  func post(_ type: CGEventType, _ pt: CGPoint) {
    CGEvent(mouseEventSource: src, mouseType: type, mouseCursorPosition: pt, mouseButton: .left)?.post(tap: .cghidEventTap)
  }
  post(.mouseMoved, from)
  usleep(80_000)
  post(.leftMouseDown, from)
  usleep(150_000)
  for i in 1...20 {
    let t = Double(i) / 20.0
    post(.leftMouseDragged, CGPoint(x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t))
    usleep(20_000)
  }
  usleep(200_000)
  post(.leftMouseUp, to)
}

func postMouseClick(x: Double, y: Double, button: String, doubleClick: Bool) {
  let pt = CGPoint(x: x, y: y)
  let src = CGEventSource(stateID: .hidSystemState)
  let downType: CGEventType = button == "right" ? .rightMouseDown : (button == "middle" ? .otherMouseDown : .leftMouseDown)
  let upType: CGEventType = button == "right" ? .rightMouseUp : (button == "middle" ? .otherMouseUp : .leftMouseUp)
  let mouseBtn: CGMouseButton = button == "right" ? .right : (button == "middle" ? .center : .left)

  CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: pt, mouseButton: mouseBtn)?.post(tap: .cghidEventTap)
  let count = doubleClick ? 2 : 1
  for i in 1...count {
    let down = CGEvent(mouseEventSource: src, mouseType: downType, mouseCursorPosition: pt, mouseButton: mouseBtn)
    down?.setIntegerValueField(.mouseEventClickState, value: Int64(i))
    down?.post(tap: .cghidEventTap)
    let up = CGEvent(mouseEventSource: src, mouseType: upType, mouseCursorPosition: pt, mouseButton: mouseBtn)
    up?.setIntegerValueField(.mouseEventClickState, value: Int64(i))
    up?.post(tap: .cghidEventTap)
  }
}

func postUnicodeText(_ text: String) {
  let src = CGEventSource(stateID: .hidSystemState)
  for ch in text {
    if ch == "\r" { continue }
    if ch == "\n" {
      CGEvent(keyboardEventSource: src, virtualKey: 36, keyDown: true)?.post(tap: .cghidEventTap)
      CGEvent(keyboardEventSource: src, virtualKey: 36, keyDown: false)?.post(tap: .cghidEventTap)
      continue
    }
    var utf16 = Array(String(ch).utf16)
    let down = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: true)
    down?.keyboardSetUnicodeString(stringLength: utf16.count, unicodeString: &utf16)
    down?.post(tap: .cghidEventTap)
    let up = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: false)
    up?.keyboardSetUnicodeString(stringLength: utf16.count, unicodeString: &utf16)
    up?.post(tap: .cghidEventTap)
    usleep(4000)
  }
}

func postKey(keycode: CGKeyCode, flags: CGEventFlags) {
  let src = CGEventSource(stateID: .hidSystemState)
  let down = CGEvent(keyboardEventSource: src, virtualKey: keycode, keyDown: true)
  down?.flags = flags
  down?.post(tap: .cghidEventTap)
  let up = CGEvent(keyboardEventSource: src, virtualKey: keycode, keyDown: false)
  up?.flags = flags
  up?.post(tap: .cghidEventTap)
}

let args = CommandLine.arguments
let cmd = args.count > 1 ? args[1] : ""

switch cmd {
case "permissions":
  let ax = AXIsProcessTrusted()
  let scr = CGPreflightScreenCaptureAccess()
  jsonOut(["accessibility": ax, "screenRecording": scr])

case "active-window":
  if let info = frontmostWindowInfo() { jsonOut(info) } else { print("null") }

case "list-windows":
  jsonOut(listOnScreenWindows())

case "focus-window":
  let needle = (args.count > 2 ? args[2] : "").lowercased()
  let apps = NSWorkspace.shared.runningApplications
  var matched: NSRunningApplication? = nil
  for a in apps {
    let hay = ((a.localizedName ?? "") + " " + (a.bundleIdentifier ?? "")).lowercased()
    if !needle.isEmpty && hay.contains(needle) { matched = a; break }
  }
  if let m = matched {
    m.activate(options: [.activateIgnoringOtherApps])
    usleep(200000)
    if let info = frontmostWindowInfo() { jsonOut(info) } else { print("null") }
  } else {
    print("null")
  }

case "tree":
  if !AXIsProcessTrusted() {
    jsonOut(["available": false, "reason": "macOS Accessibility permission is not granted. Enable SayDone in System Settings -> Privacy & Security -> Accessibility."])
    exit(0)
  }
  guard let app = NSWorkspace.shared.frontmostApplication else {
    jsonOut(["available": false, "reason": "No frontmost macOS application."])
    exit(0)
  }
  let maxNodes = args.count > 2 ? (Int(args[2]) ?? 120) : 120
  let axApp = AXUIElementCreateApplication(app.processIdentifier)
  var fwRef: CFTypeRef?
  let root: AXUIElement
  if AXUIElementCopyAttributeValue(axApp, kAXFocusedWindowAttribute as CFString, &fwRef) == .success, let fw = fwRef {
    root = (fw as! AXUIElement)
  } else {
    root = axApp
  }

  var elements: [[String: Any]] = []
  var pwBounds: [[String: Int]] = []
  var hasUnmaskable = false
  var queue: [(AXUIElement, Int)] = [(root, 0)]

  while !queue.isEmpty && elements.count < maxNodes {
    let (node, depth) = queue.removeFirst()
    if depth > 12 { continue }
    let rawRole = axString(node, kAXRoleAttribute)
    let subrole = axString(node, kAXSubroleAttribute)
    let role = normAxRole(rawRole, subrole)
    let title = axString(node, kAXTitleAttribute)
    let desc = axString(node, kAXDescriptionAttribute)
    let name = !title.isEmpty ? title : desc
    let isPw = role == "password"
    let isSens = isPw || (name + " " + desc).range(of: #"(?i)\b(?:password|passcode|pin|cvv|cvc|otp|2fa)\b|\b(?:парол|пин-?код|пін-?код|номер (?:карты|картки)|код (?:подтверждения|підтвердження))"#, options: .regularExpression) != nil
    let b = axBounds(node)

    if isPw {
      if let b = b { pwBounds.append(b) } else { hasUnmaskable = true }
    }

    var actions: [String] = []
    var actRef: CFArray?
    if AXUIElementCopyActionNames(node, &actRef) == .success, let arr = actRef as? [String] {
      actions = arr
    }

    var val: Any = NSNull()
    if !isSens && (role == "text" || role == "label" || role == "combobox") {
      let v = axString(node, kAXValueAttribute)
      if !v.isEmpty { val = String(v.prefix(200)) }
    }

    if let b = b, (!name.isEmpty || ["button", "text", "password", "menu_item", "checkbox", "tab", "list_item", "combobox", "link"].contains(role)) {
      elements.append([
        "id": "el_\(elements.count + 1)",
        "name": name,
        "role": role,
        "rawRole": rawRole,
        "value": val,
        "description": desc,
        "bounds": b,
        "states": ["enabled"],
        "isPassword": isPw,
        "isSensitive": isSens,
        "actions": actions,
        "source": "ax",
      ])
    }

    var childrenRef: CFTypeRef?
    if AXUIElementCopyAttributeValue(node, kAXChildrenAttribute as CFString, &childrenRef) == .success,
       let children = childrenRef as? [AXUIElement] {
      for c in children.prefix(80) {
        queue.append((c, depth + 1))
      }
    }
  }

  jsonOut([
    "available": true,
    "elements": elements,
    "passwordBounds": pwBounds,
    "hasUnmaskable": hasUnmaskable,
  ])

case "click-point":
  if !AXIsProcessTrusted() { fputs("Accessibility permission required\n", stderr); exit(2) }
  let x = Double(args[2]) ?? 0
  let y = Double(args[3]) ?? 0
  let btn = args.count > 4 ? args[4] : "left"
  let dbl = args.count > 5 && args[5] == "true"
  postMouseClick(x: x, y: y, button: btn, doubleClick: dbl)
  print("OK")

case "drag":
  if !AXIsProcessTrusted() { fputs("Accessibility permission required\n", stderr); exit(2) }
  guard args.count > 5, let x1 = Double(args[2]), let y1 = Double(args[3]),
        let x2 = Double(args[4]), let y2 = Double(args[5]) else {
    fputs("drag needs four coordinates\n", stderr); exit(3)
  }
  postMouseDrag(from: CGPoint(x: x1, y: y1), to: CGPoint(x: x2, y: y2))
  print("OK")

case "release-left":
  let here = CGEvent(source: nil)?.location ?? .zero
  CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: here, mouseButton: .left)?.post(tap: .cghidEventTap)
  print("OK")

case "type-text":
  if !AXIsProcessTrusted() { fputs("Accessibility permission required\n", stderr); exit(2) }
  let clearFirst = args.count > 2 && args[2] == "true"
  let pressEnter = args.count > 3 && args[3] == "true"
  let data = FileHandle.standardInput.readDataToEndOfFile()
  let text = String(data: data, encoding: .utf8) ?? ""
  if clearFirst {
    postKey(keycode: 0, flags: .maskCommand) // Cmd+A
    usleep(35000)
    postKey(keycode: 51, flags: []) // Delete/BackSpace
    usleep(35000)
  }
  postUnicodeText(text)
  if pressEnter {
    usleep(25000)
    postKey(keycode: 36, flags: []) // Return
  }
  print("OK")

case "scroll":
  if !AXIsProcessTrusted() { fputs("Accessibility permission required\n", stderr); exit(2) }
  let dir = args[2]
  let amount = Int32(args[3]) ?? 5
  let x = Double(args[4]) ?? 200
  let y = Double(args[5]) ?? 200
  let src = CGEventSource(stateID: .hidSystemState)
  CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)?.post(tap: .cghidEventTap)
  let dy: Int32 = dir == "up" ? amount * 24 : (dir == "down" ? -amount * 24 : 0)
  let dx: Int32 = dir == "left" ? amount * 24 : (dir == "right" ? -amount * 24 : 0)
  if let ev = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0) {
    ev.post(tap: .cghidEventTap)
  }
  print("OK")

case "hotkey":
  if !AXIsProcessTrusted() { fputs("Accessibility permission required\n", stderr); exit(2) }
  let keycode = CGKeyCode(Int(args[2]) ?? 0)
  let flagsRaw = UInt64(args[3]) ?? 0
  postKey(keycode: keycode, flags: CGEventFlags(rawValue: flagsRaw))
  print("OK")

default:
  fputs("Unknown subcommand\n", stderr)
  exit(1)
}
`;

const MAC_KEYCODE_MAP: Record<string, number> = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12,
  w: 13, e: 14, r: 15, y: 16, t: 17, "1": 18, "2": 19, "3": 20, "4": 21,
  "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29,
  o: 31, u: 32, i: 34, p: 35, return: 36, enter: 36, l: 37, j: 38, k: 40,
  n: 45, m: 46, tab: 48, space: 49, backspace: 51, delete: 117, del: 117,
  esc: 53, escape: 53, f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97,
  f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111, home: 115,
  pageup: 116, end: 119, pagedown: 121, left: 123, right: 124, down: 125, up: 126,
};

// CGEventFlags raw bit values on macOS
const MAC_MOD_FLAGS: Record<string, number> = {
  shift: 0x00020000,
  ctrl: 0x00040000,
  control: 0x00040000,
  alt: 0x00080000,
  option: 0x00080000,
  cmd: 0x00100000,
  command: 0x00100000,
  meta: 0x00100000,
  super: 0x00100000,
};

/**
 * Parses a human-readable hotkey string (e.g. "Cmd+A", "Cmd+Shift+S", "Return")
 * into macOS virtual keycode and CGEventFlags bitmask.
 */
export function parseMacOsHotkey(keys: string): { keycode: number; flags: number } {
  const parts = keys
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) throw new Error("Empty hotkey string.");

  let flags = 0;
  let keycode: number | undefined;
  for (const part of parts) {
    if (MAC_MOD_FLAGS[part] !== undefined) {
      flags |= MAC_MOD_FLAGS[part];
    } else if (MAC_KEYCODE_MAP[part] !== undefined) {
      keycode = MAC_KEYCODE_MAP[part];
    } else {
      throw new Error(`Unsupported macOS hotkey token: "${part}"`);
    }
  }
  if (keycode === undefined) {
    throw new Error(`macOS hotkey "${keys}" is missing a non-modifier key.`);
  }
  return { keycode, flags };
}

export class MacOsNativeUiAdapter implements NativeUiAdapter {
  public readonly platform: NodeJS.Platform = "darwin";
  public readonly backend = "macos-ax-cgevent";
  private runProc: MacOsProcessRunner;
  private helperBinaryPath?: string;

  constructor(options?: { runProcess?: MacOsProcessRunner }) {
    this.runProc = options?.runProcess ?? defaultMacOsProcessRunner;
  }

  private async ensureHelper(signal?: AbortSignal): Promise<{ cmd: string; baseArgs: string[] }> {
    if (this.helperBinaryPath && fs.existsSync(this.helperBinaryPath)) {
      return { cmd: this.helperBinaryPath, baseArgs: [] };
    }
    const hash = crypto.createHash("sha256").update(MACOS_SWIFT_HELPER).digest("hex").slice(0, 12);
    const dir = path.join(os.tmpdir(), "saydone-macos-ax");
    const srcPath = path.join(dir, `helper-${hash}.swift`);
    const binPath = path.join(dir, `helper-${hash}`);

    if (!fs.existsSync(binPath)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(srcPath, MACOS_SWIFT_HELPER, "utf8");
      try {
        await this.runProc("swiftc", ["-O", srcPath, "-o", binPath], {
          signal,
          timeoutMs: 45000,
        });
      } catch {
        // Fallback to interpreted swift if swiftc compilation fails
        return { cmd: "swift", baseArgs: [srcPath] };
      }
    }
    this.helperBinaryPath = binPath;
    return { cmd: binPath, baseArgs: [] };
  }

  private async runHelper(
    subArgs: string[],
    options?: { signal?: AbortSignal; timeoutMs?: number; input?: string },
  ): Promise<string> {
    const { cmd, baseArgs } = await this.ensureHelper(options?.signal);
    const { stdout } = await this.runProc(cmd, [...baseArgs, ...subArgs], {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs ?? 12000,
      input: options?.input,
    });
    return stdout.trim();
  }

  public async isAvailable(signal?: AbortSignal): Promise<NativeAdapterAvailability> {
    try {
      const out = await this.runHelper(["permissions"], { signal, timeoutMs: 25000 });
      const perms = JSON.parse(out) as { accessibility: boolean; screenRecording: boolean };
      if (!perms.accessibility) {
        return {
          available: false,
          backend: this.backend,
          platform: "darwin",
          reason:
            "macOS Accessibility permission is not granted. Enable SayDone in System Settings -> Privacy & Security -> Accessibility" +
            (!perms.screenRecording
              ? " (and Screen Recording for visual verification/fallback)."
              : "."),
          capabilities: {
            windowInfo: true,
            accessibilityTree: false,
            inputControl: false,
          },
        };
      }
      return {
        available: true,
        backend: this.backend,
        platform: "darwin",
        reason: perms.screenRecording
          ? undefined
          : "Accessibility is granted, but macOS Screen Recording permission is not granted (screen vision fallback disabled until enabled in System Settings -> Privacy & Security -> Screen Recording).",
        capabilities: {
          windowInfo: true,
          accessibilityTree: true,
          inputControl: true,
        },
      };
    } catch (err) {
      return {
        available: false,
        backend: this.backend,
        platform: "darwin",
        reason: `macOS Accessibility helper unavailable: ${err instanceof Error ? err.message : String(err)}`,
        capabilities: {
          windowInfo: false,
          accessibilityTree: false,
          inputControl: false,
        },
      };
    }
  }

  public async getActiveWindow(signal?: AbortSignal): Promise<NativeWindowInfo | null> {
    try {
      const out = await this.runHelper(["active-window"], { signal, timeoutMs: 8000 });
      if (!out || out === "null") return null;
      return JSON.parse(out) as NativeWindowInfo;
    } catch {
      return null;
    }
  }

  public async listWindows(signal?: AbortSignal): Promise<NativeWindowInfo[]> {
    try {
      const out = await this.runHelper(["list-windows"], { signal, timeoutMs: 8000 });
      const parsed = JSON.parse(out) as NativeWindowInfo[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public async focusWindow(query: string, signal?: AbortSignal): Promise<NativeWindowInfo | null> {
    const out = await this.runHelper(["focus-window", query], { signal, timeoutMs: 8000 });
    if (!out || out === "null") return null;
    return JSON.parse(out) as NativeWindowInfo;
  }

  public async getElementTree(options?: {
    windowId?: string;
    maxNodes?: number;
    signal?: AbortSignal;
  }): Promise<NativeElementTreeResult> {
    const active = await this.getActiveWindow(options?.signal);
    if (!active) {
      throw new Error("Blocked (fail-closed): cannot determine active macOS window.");
    }
    const maxNodes = Math.min(200, Math.max(10, options?.maxNodes ?? 120));
    const out = await this.runHelper(["tree", String(maxNodes)], {
      signal: options?.signal,
      timeoutMs: 12000,
    });
    const parsed = JSON.parse(out) as {
      available: boolean;
      reason?: string;
      elements?: NativeUiElement[];
      passwordBounds?: BoundingBox[];
      hasUnmaskable?: boolean;
    };
    if (!parsed.available) {
      throw new Error(
        parsed.reason ??
          "macOS Accessibility permission is required to read UI elements.",
      );
    }
    return {
      window: active,
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      source: parsed.elements && parsed.elements.length > 0 ? "ax" : "window-only",
      atSpiAvailable: true,
      passwordFieldBounds: Array.isArray(parsed.passwordBounds) ? parsed.passwordBounds : [],
      hasUnmaskablePasswordField: Boolean(parsed.hasUnmaskable),
    };
  }

  public async clickElement(
    element: NativeUiElement,
    signal?: AbortSignal,
  ): Promise<{ method: "ax-press" | "cgevent"; point: { x: number; y: number } }> {
    const cx = Math.round(element.bounds.x + element.bounds.width / 2);
    const cy = Math.round(element.bounds.y + element.bounds.height / 2);
    await this.clickPoint(cx, cy, { signal });
    return { method: "cgevent", point: { x: cx, y: cy } };
  }

  public async clickPoint(
    x: number,
    y: number,
    options?: {
      button?: "left" | "right" | "middle";
      doubleClick?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<void> {
    await this.runHelper(
      [
        "click-point",
        String(Math.round(x)),
        String(Math.round(y)),
        options?.button ?? "left",
        options?.doubleClick ? "true" : "false",
      ],
      { signal: options?.signal, timeoutMs: 8000 },
    );
  }

  public async drag(
    from: { x: number; y: number },
    to: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) throw new Error("Aborted by user stop.");
    const points = [from.x, from.y, to.x, to.y].map((v) => String(Math.round(v)));
    try {
      await this.runHelper(["drag", ...points], { signal, timeoutMs: 8000 });
    } catch (err) {
      await this.runHelper(["release-left"], { timeoutMs: 4000 }).catch(() => {});
      throw err;
    }
  }

  public async typeText(
    text: string,
    options?: {
      element?: NativeUiElement;
      point?: { x: number; y: number };
      pressEnter?: boolean;
      clearFirst?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<void> {
    if (options?.signal?.aborted) throw new Error("Aborted by user stop.");
    if (options?.element) {
      await this.clickElement(options.element, options.signal);
    } else if (options?.point) {
      await this.clickPoint(options.point.x, options.point.y, { signal: options.signal });
    }
    await this.runHelper(
      ["type-text", options?.clearFirst ? "true" : "false", options?.pressEnter ? "true" : "false"],
      { signal: options?.signal, timeoutMs: 12000, input: text },
    );
  }

  public async scroll(
    direction: "up" | "down" | "left" | "right",
    amount = 5,
    point?: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void> {
    await this.runHelper(
      [
        "scroll",
        direction,
        String(Math.max(1, Math.min(30, Math.round(amount)))),
        String(Math.round(point?.x ?? 200)),
        String(Math.round(point?.y ?? 200)),
      ],
      { signal, timeoutMs: 8000 },
    );
  }

  public async pressHotkey(keys: string, signal?: AbortSignal): Promise<void> {
    const { keycode, flags } = parseMacOsHotkey(keys);
    await this.runHelper(["hotkey", String(keycode), String(flags)], {
      signal,
      timeoutMs: 8000,
    });
  }
}

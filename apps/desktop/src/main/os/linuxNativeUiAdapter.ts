import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import type { BoundingBox } from "../../shared/types";
import type {
  NativeAdapterAvailability,
  NativeElementTreeResult,
  NativeUiAdapter,
  NativeUiElement,
  NativeWindowInfo,
} from "./nativeUiAdapter";

export type LinuxProcessRunner = (
  file: string,
  args: string[],
  options?: { signal?: AbortSignal; timeoutMs?: number; input?: string },
) => Promise<{ stdout: Buffer; stderr: string }>;

function defaultLinuxProcessRunner(
  file: string,
  args: string[],
  options?: { signal?: AbortSignal; timeoutMs?: number; input?: string },
): Promise<{ stdout: Buffer; stderr: string }> {
  const timeoutMs = options?.timeoutMs ?? 10000;
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new Error("Aborted by user stop."));
      return;
    }

    const child = spawn(file, args, {
      // Without a UTF-8 locale xdotool refuses every letter outside English.
      env: /utf-?8/i.test(process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || "")
        ? process.env
        : { ...process.env, LC_ALL: "C.UTF-8" },
      stdio: [options?.input !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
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
      else resolve({ stdout: Buffer.concat(chunks), stderr });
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

    child.stdout?.on("data", (d: Buffer) => chunks.push(d));
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => finish(err));
    child.on("close", (code) => {
      if (code === 0) finish();
      else finish(new Error(stderr.trim() || `${file} exited with code ${code}`));
    });

    if (options?.input !== undefined && child.stdin) {
      child.stdin.write(options.input);
      child.stdin.end();
    }
  });
}

/** Pieces of a text that each use at most `max` different letters from outside the English keyboard. */
export function splitByLetters(text: string, max: number): string[] {
  const parts: string[] = [];
  let part = "";
  let used = new Set<string>();
  for (const c of text) {
    if (c > "\x7f" && !used.has(c) && used.size === max) {
      parts.push(part);
      part = "";
      used = new Set();
    }
    if (c > "\x7f") used.add(c);
    part += c;
  }
  if (part) parts.push(part);
  return parts;
}

/** The accessibility bindings belong to one Python version, which is not always the default one. */
function systemPythons(): string[] {
  try {
    return fs.readdirSync("/usr/bin").filter((f) => /^python3\.\d+$/.test(f)).sort().reverse().map((f) => `/usr/bin/${f}`);
  } catch {
    return [];
  }
}

const ATSPI_TREE_PYTHON = `
import json, re, sys

SENSITIVE_RE = re.compile(r"\\b(?:password|passcode|pin|cvv|cvc|otp|2fa)\\b|\\b(?:парол|пин-?код|пін-?код|номер (?:карты|картки)|код (?:подтверждения|підтвердження))", re.I)

target_pid = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 0
target_title = (sys.argv[2] if len(sys.argv) > 2 else "").lower()
max_nodes = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 120
reveal_id = sys.argv[4] if len(sys.argv) > 4 else ""
revealed = False
GROUPS = ("panel", "section", "grouping", "table_row", "list_item", "form", "article", "landmark", "tree_item")

try:
    import gi
    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi
except Exception as e:
    print(json.dumps({"available": False, "reason": f"AT-SPI GI bindings unavailable: {e}", "elements": [], "passwordBounds": []}))
    sys.exit(0)

def norm_role(raw):
    r = (raw or "").lower().replace(" ", "_")
    mapping = {
        "push_button": "button",
        "toggle_button": "button",
        "password_text": "password",
        "entry": "text",
        "text": "text",
        "menu_item": "menu_item",
        "check_box": "checkbox",
        "radio_button": "radio",
        "page_tab": "tab",
        "list_item": "list_item",
        "combo_box": "combobox",
        "link": "link",
        "label": "label",
    }
    return mapping.get(r, r or "unknown")

try:
    desktop = Atspi.get_desktop(0)
    if desktop is None:
        print(json.dumps({"available": False, "reason": "AT-SPI desktop registry returned None", "elements": [], "passwordBounds": []}))
        sys.exit(0)

    elements = []
    password_bounds = []
    has_unmaskable_pw = False

    def walk(node, depth, within=""):
        global has_unmaskable_pw, revealed
        if node is None or depth > 14 or len(elements) >= max_nodes:
            return
        try:
            raw_role = node.get_role_name() or ""
            role = norm_role(raw_role)
            name = (node.get_name() or "").strip()
            desc = (node.get_description() or "").strip()
            state_set = node.get_state_set()
            states = [s.value_nick for s in state_set.get_states()] if state_set else []
            is_pw = role == "password" or "password" in raw_role.lower()
            is_sensitive = is_pw or bool(SENSITIVE_RE.search(name + " " + desc))

            bounds = {"x": 0, "y": 0, "width": 0, "height": 0}
            try:
                comp = node.get_component_iface()
                if comp is not None:
                    ext = comp.get_extents(Atspi.CoordType.SCREEN)
                    bounds = {"x": int(ext.x), "y": int(ext.y), "width": int(ext.width), "height": int(ext.height)}
            except Exception:
                pass

            if is_pw:
                if bounds["width"] > 0 and bounds["height"] > 0:
                    password_bounds.append(bounds)
                else:
                    has_unmaskable_pw = True

            actions = []
            try:
                act = node.get_action_iface()
                if act is not None:
                    for ai in range(min(act.get_n_actions(), 5)):
                        an = act.get_action_name(ai)
                        if an:
                            actions.append(an)
            except Exception:
                pass

            val = None
            if not is_sensitive and role in ("text", "combobox", "label"):
                try:
                    ti = node.get_text_iface()
                    if ti is not None:
                        cnt = min(ti.get_character_count(), 4000)
                        if cnt > 0:
                            val = Atspi.Text.get_text(node, 0, cnt)
                except Exception:
                    pass

            if (name or role in ("button", "text", "password", "menu_item", "checkbox", "tab", "list_item", "combobox", "link")) and bounds["width"] > 0 and bounds["height"] > 0:
                elements.append({
                    "id": f"el_{len(elements) + 1}",
                    "name": name,
                    "role": role,
                    "rawRole": raw_role,
                    "value": val,
                    "description": desc,
                    "bounds": bounds,
                    "states": states[:12],
                    "isPassword": is_pw,
                    "isSensitive": is_sensitive,
                    "actions": actions,
                    "source": "at-spi",
                    "within": within,
                })
                if reveal_id and elements[-1]["id"] == reveal_id:
                    revealed = bool(comp and comp.scroll_to(Atspi.ScrollType.ANYWHERE))

            n_children = min(node.get_child_count(), 400)
            for ci in range(n_children):
                if len(elements) >= max_nodes:
                    break
                walk(node.get_child_at_index(ci), depth + 1, name if name and role in GROUPS else within)
        except Exception:
            return

    matched_app = None
    for i in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(i)
        if app is None:
            continue
        try:
            pid = app.get_process_id()
            aname = (app.get_name() or "").lower()
            if target_pid and pid == target_pid:
                matched_app = app
                break
            if target_title and aname and (aname in target_title or target_title in aname):
                matched_app = app
        except Exception:
            continue

    if matched_app is not None:
        walk(matched_app, 0)

    print(json.dumps({
        "available": True,
        "elements": elements,
        "passwordBounds": password_bounds,
        "hasUnmaskablePasswordField": has_unmaskable_pw,
        "revealed": revealed,
    }))
except Exception as e:
    print(json.dumps({"available": False, "reason": str(e), "elements": [], "passwordBounds": []}))
`;

const HOTKEY_TOKEN_MAP: Record<string, string> = {
  ctrl: "ctrl",
  control: "ctrl",
  cmd: "ctrl",
  command: "ctrl",
  super: "super",
  meta: "super",
  alt: "alt",
  option: "alt",
  shift: "shift",
  enter: "Return",
  return: "Return",
  esc: "Escape",
  escape: "Escape",
  tab: "Tab",
  space: "space",
  backspace: "BackSpace",
  del: "Delete",
  delete: "Delete",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  home: "Home",
  end: "End",
  pageup: "Prior",
  pagedown: "Next",
};

/**
 * Normalizes a human-readable hotkey string (e.g. "Ctrl+Shift+S", "Enter", "Alt+Tab")
 * into an xdotool key expression ("ctrl+shift+s", "Return", "alt+Tab").
 */
export function normalizeXdotoolHotkey(keys: string): string {
  const parts = keys
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error("Empty hotkey string.");
  }
  return parts
    .map((token) => {
      const lower = token.toLowerCase();
      if (HOTKEY_TOKEN_MAP[lower]) return HOTKEY_TOKEN_MAP[lower];
      if (/^f([1-9]|1[0-2])$/i.test(token)) return token.toUpperCase();
      if (token.length === 1) return token.toLowerCase();
      return token;
    })
    .join("+");
}

const DRAG_STEPS = 20;

export class LinuxNativeUiAdapter implements NativeUiAdapter {
  public readonly platform: NodeJS.Platform = "linux";
  public readonly backend = "linux-atspi-x11";
  private runProc: LinuxProcessRunner;
  private display: string;
  private cachedHasXdotool?: boolean;
  private python = "python3";
  private cachedAtSpi?: { available: boolean; reason?: string };

  constructor(options?: { runProcess?: LinuxProcessRunner; display?: string }) {
    this.runProc = options?.runProcess ?? defaultLinuxProcessRunner;
    this.display = options?.display ?? process.env.DISPLAY ?? ":0";
  }

  public async isAvailable(signal?: AbortSignal): Promise<NativeAdapterAvailability> {
    if (this.cachedHasXdotool === undefined) {
      try {
        await this.runProc("which", ["xdotool"], { signal, timeoutMs: 2500 });
        this.cachedHasXdotool = true;
      } catch {
        this.cachedHasXdotool = false;
      }
    }
    const hasXdotool = this.cachedHasXdotool;

    const hasDisplay = Boolean(process.env.DISPLAY || this.display);
    if (this.cachedAtSpi === undefined) {
      this.cachedAtSpi = { available: false, reason: "AT-SPI GI bindings unavailable" };
      // A Python the user installed comes first in PATH but lacks the system's accessibility bindings.
      for (const python of ["python3", "/usr/bin/python3", ...systemPythons()]) {
        try {
          const res = await this.runProc(
            python,
            ["-c", "import gi; gi.require_version('Atspi','2.0'); from gi.repository import Atspi; print('ok')"],
            { signal, timeoutMs: 3000 },
          );
          if (res.stdout.toString("utf8").trim() !== "ok") continue;
          this.python = python;
          this.cachedAtSpi = { available: true };
          break;
        } catch {
          // try the next one
        }
      }
    }
    const hasAtSpi = this.cachedAtSpi.available;

    return {
      available: hasXdotool && hasDisplay,
      backend: this.backend,
      platform: this.platform,
      reason:
        !hasDisplay
          ? "No X11 DISPLAY set."
          : !hasXdotool
            ? "xdotool is not installed."
            : hasAtSpi
              ? undefined
              : "AT-SPI Python bindings unavailable; using X11 window metadata + Screen Vision fallback + xdotool.",
      capabilities: {
        windowInfo: hasXdotool && hasDisplay,
        accessibilityTree: hasAtSpi,
        inputControl: hasXdotool && hasDisplay,
      },
    };
  }

  public async getActiveWindow(signal?: AbortSignal): Promise<NativeWindowInfo | null> {
    try {
      const idRes = await this.runProc("xdotool", ["getactivewindow"], {
        signal,
        timeoutMs: 4000,
      });
      const winId = idRes.stdout.toString("utf8").trim();
      if (!winId) return null;

      const [nameRes, geomRes, xpropRes] = await Promise.all([
        this.runProc("xdotool", ["getwindowname", winId], { signal, timeoutMs: 4000 }).catch(
          () => ({ stdout: Buffer.alloc(0), stderr: "" }),
        ),
        this.runProc("xdotool", ["getwindowgeometry", "--shell", winId], {
          signal,
          timeoutMs: 4000,
        }),
        this.runProc("xprop", ["-id", winId, "WM_CLASS", "_NET_WM_PID"], {
          signal,
          timeoutMs: 4000,
        }).catch(() => ({ stdout: Buffer.alloc(0), stderr: "" })),
      ]);

      const title = nameRes.stdout.toString("utf8").trim();
      const geomText = geomRes.stdout.toString("utf8");
      const num = (key: string): number => {
        const m = geomText.match(new RegExp(`^${key}=(-?\\d+)`, "m"));
        return m ? Number(m[1]) : 0;
      };

      const bounds: BoundingBox = {
        x: Math.max(0, num("X")),
        y: Math.max(0, num("Y")),
        width: Math.max(1, num("WIDTH")),
        height: Math.max(1, num("HEIGHT")),
      };

      const xpropText = xpropRes.stdout.toString("utf8");
      const wmClassMatch = xpropText.match(/WM_CLASS\(STRING\)\s*=\s*"([^"]+)"(?:,\s*"([^"]+)")?/);
      const wmClass = wmClassMatch ? [wmClassMatch[1], wmClassMatch[2]].filter(Boolean).join(".") : "";
      const appName = wmClassMatch?.[2] || wmClassMatch?.[1] || title;
      const pidMatch = xpropText.match(/_NET_WM_PID\(CARDINAL\)\s*=\s*(\d+)/);
      const pid = pidMatch ? Number(pidMatch[1]) : undefined;

      return {
        id: winId,
        title,
        appName,
        wmClass,
        pid,
        bounds,
        scaleFactor: 1,
        focused: true,
      };
    } catch {
      return null;
    }
  }

  public async listWindows(signal?: AbortSignal): Promise<NativeWindowInfo[]> {
    try {
      const res = await this.runProc("wmctrl", ["-l", "-G", "-p", "-x"], {
        signal,
        timeoutMs: 4000,
      });
      const lines = res.stdout
        .toString("utf8")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const out: NativeWindowInfo[] = [];
      for (const line of lines) {
        // Format: 0x00400003  0 2777074 110 138 817 485 xfce4-terminal.Xfce4-terminal hostname Title...
        const m = line.match(
          /^(0x[0-9a-fA-F]+)\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+\S+\s+(.*)$/,
        );
        if (!m) continue;
        const decId = String(parseInt(m[1], 16));
        const pid = Number(m[3]) || undefined;
        const wmClass = m[8];
        const appName = wmClass.includes(".") ? wmClass.split(".")[1] || wmClass : wmClass;
        out.push({
          id: decId,
          title: m[9].trim(),
          appName,
          wmClass,
          pid,
          bounds: {
            x: Math.max(0, Number(m[4])),
            y: Math.max(0, Number(m[5])),
            width: Math.max(1, Number(m[6])),
            height: Math.max(1, Number(m[7])),
          },
          scaleFactor: 1,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  public async focusWindow(query: string, signal?: AbortSignal): Promise<NativeWindowInfo | null> {
    const needle = query.trim().toLowerCase();
    if (!needle) return null;

    const windows = await this.listWindows(signal);
    const match = windows.find((w) => {
      const hay = `${w.title} ${w.appName} ${w.wmClass ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
    if (!match) return null;

    await this.runProc("xdotool", ["windowactivate", "--sync", match.id], {
      signal,
      timeoutMs: 5000,
    });
    return (await this.getActiveWindow(signal)) ?? match;
  }

  public async getElementTree(options?: {
    windowId?: string;
    maxNodes?: number;
    signal?: AbortSignal;
  }): Promise<NativeElementTreeResult> {
    const active = await this.getActiveWindow(options?.signal);
    if (!active) {
      throw new Error("Blocked (fail-closed): cannot determine active Linux window.");
    }

    if (this.cachedAtSpi && !this.cachedAtSpi.available) {
      return {
        window: active,
        elements: [],
        source: "window-only",
        atSpiAvailable: false,
        atSpiReason: this.cachedAtSpi.reason ?? "AT-SPI unavailable",
        passwordFieldBounds: [],
      };
    }

    const maxNodes = Math.min(800, Math.max(10, options?.maxNodes ?? 120));
    try {
      const pyRes = await this.runProc(
        this.python,
        [
          "-c",
          ATSPI_TREE_PYTHON,
          String(active.pid ?? 0),
          active.title || active.appName,
          String(maxNodes),
        ],
        { signal: options?.signal, timeoutMs: 6000 },
      );
      const parsed = JSON.parse(pyRes.stdout.toString("utf8").trim()) as {
        available: boolean;
        reason?: string;
        elements?: NativeUiElement[];
        passwordBounds?: BoundingBox[];
        hasUnmaskablePasswordField?: boolean;
      };

      if (parsed.available) {
        return {
          window: active,
          elements: Array.isArray(parsed.elements) ? parsed.elements : [],
          source: parsed.elements && parsed.elements.length > 0 ? "at-spi" : "window-only",
          atSpiAvailable: true,
          passwordFieldBounds: Array.isArray(parsed.passwordBounds) ? parsed.passwordBounds : [],
          hasUnmaskablePasswordField: Boolean(parsed.hasUnmaskablePasswordField),
        };
      }

      return {
        window: active,
        elements: [],
        source: "window-only",
        atSpiAvailable: false,
        atSpiReason: parsed.reason ?? "AT-SPI unavailable",
        passwordFieldBounds: [],
      };
    } catch (err) {
      if (options?.signal?.aborted) throw new Error("Aborted by user stop.");
      return {
        window: active,
        elements: [],
        source: "window-only",
        atSpiAvailable: false,
        atSpiReason: err instanceof Error ? err.message : String(err),
        passwordFieldBounds: [],
      };
    }
  }

  public async revealElement(element: NativeUiElement, signal?: AbortSignal): Promise<boolean> {
    const active = await this.getActiveWindow(signal);
    if (!active) return false;
    const out = await this.runProc(
      this.python,
      ["-c", ATSPI_TREE_PYTHON, String(active.pid ?? 0), active.title || active.appName, "800", element.id],
      { signal, timeoutMs: 6000 },
    );
    return Boolean((JSON.parse(out.stdout.toString("utf8").trim()) as { revealed?: boolean }).revealed);
  }

  public async clickElement(
    element: NativeUiElement,
    signal?: AbortSignal,
  ): Promise<{ method: "at-spi-action" | "xdotool"; point: { x: number; y: number } }> {
    const cx = Math.round(element.bounds.x + element.bounds.width / 2);
    const cy = Math.round(element.bounds.y + element.bounds.height / 2);
    await this.clickPoint(cx, cy, { signal });
    return { method: "xdotool", point: { x: cx, y: cy } };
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
    // Not "mousemove --sync": it waits for ever when the pointer is already at that point.
    const btn = options?.button === "right" ? "3" : options?.button === "middle" ? "2" : "1";
    const rx = String(Math.round(x));
    const ry = String(Math.round(y));
    const args = options?.doubleClick
      ? ["mousemove", rx, ry, "sleep", "0.03", "click", "--repeat", "2", "--delay", "60", btn]
      : ["mousemove", rx, ry, "sleep", "0.03", "click", btn];
    await this.runProc("xdotool", args, { signal: options?.signal, timeoutMs: 5000 });
  }

  public async drag(
    from: { x: number; y: number },
    to: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) throw new Error("Aborted by user stop.");
    const at = (t: number) => [
      String(Math.max(0, Math.round(from.x + (to.x - from.x) * t))),
      String(Math.max(0, Math.round(from.y + (to.y - from.y) * t))),
    ];
    // Apps start a drag only after the pointer has really travelled, so it moves in steps.
    const args = ["mousemove", ...at(0), "sleep", "0.08", "mousedown", "1", "sleep", "0.15"];
    for (let i = 1; i <= DRAG_STEPS; i++) args.push("mousemove", ...at(i / DRAG_STEPS), "sleep", "0.02");
    args.push("sleep", "0.2", "mouseup", "1");
    try {
      await this.runProc("xdotool", args, { signal, timeoutMs: 6000 });
    } catch (err) {
      await this.runProc("xdotool", ["mouseup", "1"], { timeoutMs: 3000 }).catch(() => {});
      throw err;
    }
  }

  /**
   * xdotool gives every letter that is not on the keyboard the same spare key, one after another, and programs
   * lose letters on the way. So all letters of a piece get their own spare key first.
   */
  private async typeCharacters(text: string, signal?: AbortSignal): Promise<void> {
    const type = (part: string, delay = 12) =>
      this.runProc("xdotool", ["type", "--clearmodifiers", "--delay", String(delay), "--", part], {
        signal,
        timeoutMs: Math.max(6000, part.length * (delay + 40) + 3000),
      });
    if (!/[^\x00-\x7f]/.test(text)) {
      await type(text);
      return;
    }
    let spare: string[] = [];
    try {
      const { stdout } = await this.runProc("xmodmap", ["-pke"], { signal, timeoutMs: 3000 });
      spare = [...stdout.toString("utf8").matchAll(/^keycode\s+(\d+)\s*=\s*$/gm)].map((m) => m[1]);
      // Some keys without a letter still act as Alt or Ctrl.
      const held = (await this.runProc("xmodmap", ["-pm"], { signal, timeoutMs: 3000 })).stdout.toString("utf8");
      const modifiers = new Set([...held.matchAll(/\(0x([0-9a-f]+)\)/gi)].map((m) => String(parseInt(m[1], 16))));
      spare = spare.filter((k) => !modifiers.has(k));
    } catch {
      spare = [];
      if (signal?.aborted) throw new Error("Aborted by user stop.");
    }
    if (spare.length < 4) {
      await type(text, 120);
      return;
    }
    const setKeys = (lines: string[], stop?: AbortSignal) =>
      this.runProc("xmodmap", ["-"], { signal: stop, timeoutMs: 3000, input: lines.join("\n") });
    try {
      for (const part of splitByLetters(text, spare.length * 2)) {
        const letters = [...new Set([...part].filter((c) => c > "\x7f"))];
        if (letters.length) {
          // Two letters share a key: one alone, one with Shift.
          const sym = (c?: string) => (c ? `U${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` : "NoSymbol");
          const lines: string[] = [];
          for (let i = 0; i < letters.length; i += 2) {
            lines.push(`keycode ${spare[i / 2]} = ${sym(letters[i])} ${sym(letters[i + 1])}`);
          }
          await setKeys(lines, signal);
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        await type(part);
        // The program still has to read the last keys before they change their meaning.
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    } finally {
      await setKeys(spare.map((k) => `keycode ${k} =`)).catch(() => {});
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

    if (options?.clearFirst) {
      // Cross-toolkit clear:
      // 1) Ctrl+Home -> Ctrl+Shift+End -> BackSpace (works in GTK, Qt, Electron, AND Tk multiline text widgets where Ctrl+A only jumps to line start)
      // 2) Home -> Shift+End -> BackSpace (covers single-line entry widgets)
      await this.runProc(
        "xdotool",
        [
          "key",
          "--clearmodifiers",
          "--delay",
          "20",
          "ctrl+Home",
          "ctrl+shift+End",
          "BackSpace",
          "Home",
          "shift+End",
          "BackSpace",
        ],
        {
          signal: options?.signal,
          timeoutMs: 5000,
        },
      );
    }

    if (text.length > 0) {
      await this.typeCharacters(text, options?.signal);
    }

    if (options?.pressEnter) {
      await this.runProc("xdotool", ["key", "--clearmodifiers", "Return"], {
        signal: options?.signal,
        timeoutMs: 4000,
      });
    }
  }

  public async scroll(
    direction: "up" | "down" | "left" | "right",
    amount = 5,
    point?: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) throw new Error("Aborted by user stop.");
    const steps = Math.max(1, Math.min(30, Math.round(amount)));
    const buttonMap: Record<"up" | "down" | "left" | "right", string> = {
      up: "4",
      down: "5",
      left: "6",
      right: "7",
    };

    const args: string[] = [];
    if (point) {
      args.push("mousemove", String(Math.round(point.x)), String(Math.round(point.y)), "sleep", "0.03");
    }
    args.push("click", "--repeat", String(steps), "--delay", "25", buttonMap[direction]);
    await this.runProc("xdotool", args, { signal, timeoutMs: 6000 });
  }

  public async pressHotkey(keys: string, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw new Error("Aborted by user stop.");
    const normalized = normalizeXdotoolHotkey(keys);
    await this.runProc("xdotool", ["key", "--clearmodifiers", normalized], {
      signal,
      timeoutMs: 5000,
    });
  }

  public async captureWindowFingerprint(
    window: NativeWindowInfo,
    signal?: AbortSignal,
  ): Promise<string | null> {
    try {
      const disp = process.env.DISPLAY ?? this.display;
      let x = Math.max(0, Math.round(window.bounds.x));
      let y = Math.max(0, Math.round(window.bounds.y));
      let w = Math.max(16, Math.round(window.bounds.width));
      let h = Math.max(16, Math.round(window.bounds.height));
      try {
        const dg = await this.runProc("xdotool", ["getdisplaygeometry"], { signal, timeoutMs: 2500 });
        const parts = dg.stdout.toString("utf8").trim().split(/\s+/).map(Number);
        if (parts.length >= 2 && parts[0] > 0 && parts[1] > 0) {
          x = Math.min(x, Math.max(0, parts[0] - 16));
          y = Math.min(y, Math.max(0, parts[1] - 16));
          w = Math.max(16, Math.min(w, parts[0] - x));
          h = Math.max(16, Math.min(h, parts[1] - y));
        }
      } catch {
        // ignore
      }
      const { stdout } = await this.runProc(
        "ffmpeg",
        [
          "-loglevel",
          "error",
          "-f",
          "x11grab",
          "-video_size",
          `${w}x${h}`,
          "-i",
          `${disp}+${x},${y}`,
          "-frames:v",
          "1",
          "-f",
          "image2pipe",
          "-vcodec",
          "png",
          "-",
        ],
        { signal, timeoutMs: 5000 },
      );
      if (!stdout || stdout.length < 32) return null;
      return crypto.createHash("sha256").update(stdout).digest("hex").slice(0, 16);
    } catch {
      return null;
    }
  }
}

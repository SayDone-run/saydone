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

export type WindowsProcessRunner = (
  file: string,
  args: string[],
  options?: { signal?: AbortSignal; timeoutMs?: number; input?: string },
) => Promise<{ stdout: string; stderr: string }>;

function defaultWindowsProcessRunner(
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
      windowsHide: true,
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

// Shared Win32 P/Invoke definitions for PowerShell (UTF-8 safe, multi-monitor virtual desktop, Unicode SendInput, DPI, elevation)
const WIN32_CSHARP = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class SayDoneWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT { public uint type; public InputUnion U; }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
  }

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  public static string GetClassName(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return "";
    var sb = new StringBuilder(128);
    int n = GetClassNameW(hWnd, sb, sb.Capacity);
    return n > 0 ? sb.ToString() : "";
  }

  public static string GetControlText(IntPtr hWnd, int maxChars) {
    if (hWnd == IntPtr.Zero) return "";
    int len = (int)SendMessageW(hWnd, 0x000E, IntPtr.Zero, IntPtr.Zero); // WM_GETTEXTLENGTH
    if (len <= 0) return GetTitle(hWnd);
    int cap = Math.Min(len, maxChars) + 1;
    var sb = new StringBuilder(cap);
    SendMessageW(hWnd, 0x000D, (IntPtr)cap, sb); // WM_GETTEXT
    return sb.ToString();
  }

  public static bool IsPasswordControl(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    string cls = GetClassName(hWnd).ToUpperInvariant();
    if (!cls.Contains("EDIT")) return false;
    int style = GetWindowLong(hWnd, -16); // GWL_STYLE
    if ((style & 0x0020) != 0) return true; // ES_PASSWORD
    IntPtr pwChar = SendMessageW(hWnd, 0x00D2, IntPtr.Zero, IntPtr.Zero); // EM_GETPASSWORDCHAR
    return pwChar != IntPtr.Zero;
  }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  [DllImport("user32.dll")] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr hObject);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr TokenHandle, int TokenInformationClass, out uint TokenInformation, uint TokenInformationLength, out uint ReturnLength);

  public static string GetTitle(IntPtr hWnd) {
    int len = GetWindowTextLengthW(hWnd);
    if (len <= 0) return "";
    var sb = new StringBuilder(len + 1);
    GetWindowTextW(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  public static double GetScale(IntPtr hWnd) {
    try {
      uint dpi = GetDpiForWindow(hWnd);
      if (dpi >= 96) return Math.Round(dpi / 96.0, 2);
    } catch {}
    return 1.0;
  }

  public static bool IsProcessElevated(uint pid) {
    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    const uint TOKEN_QUERY = 0x0008;
    const int TokenElevation = 20;
    IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (hProc == IntPtr.Zero) {
      int err = Marshal.GetLastWin32Error();
      // ERROR_ACCESS_DENIED (5) on a higher-integrity / elevated process
      return err == 5;
    }
    try {
      IntPtr hToken;
      if (!OpenProcessToken(hProc, TOKEN_QUERY, out hToken)) {
        return Marshal.GetLastWin32Error() == 5;
      }
      try {
        uint elevated = 0;
        uint retLen = 0;
        if (GetTokenInformation(hToken, TokenElevation, out elevated, sizeof(uint), out retLen)) {
          return elevated != 0;
        }
        return false;
      } finally { CloseHandle(hToken); }
    } finally { CloseHandle(hProc); }
  }

  public static bool IsSelfElevated() {
    return IsProcessElevated((uint)Process.GetCurrentProcess().Id);
  }

  public static void MoveAndClick(int x, int y, string button, bool doubleClick) {
    SetProcessDPIAware();
    int vx = GetSystemMetrics(76); // SM_XVIRTUALSCREEN
    int vy = GetSystemMetrics(77); // SM_YVIRTUALSCREEN
    int vw = Math.Max(1, GetSystemMetrics(78)); // SM_CXVIRTUALSCREEN
    int vh = Math.Max(1, GetSystemMetrics(79)); // SM_CYVIRTUALSCREEN

    int normX = (int)Math.Round(((x - vx) * 65535.0) / Math.Max(1, vw - 1));
    int normY = (int)Math.Round(((y - vy) * 65535.0) / Math.Max(1, vh - 1));

    uint downFlag = 0x0002; // LEFTDOWN
    uint upFlag = 0x0004;   // LEFTUP
    if (button == "right") { downFlag = 0x0008; upFlag = 0x0010; }
    else if (button == "middle") { downFlag = 0x0020; upFlag = 0x0040; }

    var list = new List<INPUT>();
    list.Add(new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dx = normX, dy = normY, dwFlags = 0x0001 | 0x8000 | 0x4000 } } });
    int clicks = doubleClick ? 2 : 1;
    for (int i = 0; i < clicks; i++) {
      list.Add(new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dx = normX, dy = normY, dwFlags = downFlag | 0x8000 | 0x4000 } } });
      list.Add(new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dx = normX, dy = normY, dwFlags = upFlag | 0x8000 | 0x4000 } } });
    }
    SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }

  static void SendMouse(int x, int y, uint flags) {
    int vx = GetSystemMetrics(76);
    int vy = GetSystemMetrics(77);
    int vw = Math.Max(1, GetSystemMetrics(78));
    int vh = Math.Max(1, GetSystemMetrics(79));
    int normX = (int)Math.Round(((x - vx) * 65535.0) / Math.Max(1, vw - 1));
    int normY = (int)Math.Round(((y - vy) * 65535.0) / Math.Max(1, vh - 1));
    var inputs = new INPUT[] {
      new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dx = normX, dy = normY, dwFlags = 0x0001 | 0x8000 | 0x4000 | flags } } },
    };
    if (SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT))) != 1) throw new Exception("Windows refused the mouse input.");
  }

  public static void ReleaseLeft() {
    var inputs = new INPUT[] { new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = 0x0004 } } } };
    SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
  }

  public static void Drag(int x1, int y1, int x2, int y2) {
    SetProcessDPIAware();
    SendMouse(x1, y1, 0);
    System.Threading.Thread.Sleep(80);
    try {
      SendMouse(x1, y1, 0x0002);
      System.Threading.Thread.Sleep(150);
      for (int i = 1; i <= 20; i++) {
        SendMouse(x1 + (x2 - x1) * i / 20, y1 + (y2 - y1) * i / 20, 0);
        System.Threading.Thread.Sleep(20);
      }
      System.Threading.Thread.Sleep(200);
    } finally {
      ReleaseLeft();
    }
  }

  public static void ScrollWheel(int x, int y, string direction, int amount) {
    SetProcessDPIAware();
    int vx = GetSystemMetrics(76);
    int vy = GetSystemMetrics(77);
    int vw = Math.Max(1, GetSystemMetrics(78));
    int vh = Math.Max(1, GetSystemMetrics(79));
    int normX = (int)Math.Round(((x - vx) * 65535.0) / Math.Max(1, vw - 1));
    int normY = (int)Math.Round(((y - vy) * 65535.0) / Math.Max(1, vh - 1));

    uint flag = (direction == "left" || direction == "right") ? 0x1000u : 0x0800u; // HWHEEL / WHEEL
    int delta = amount * 120;
    if (direction == "down" || direction == "left") delta = -delta;

    var inputs = new INPUT[] {
      new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dx = normX, dy = normY, dwFlags = 0x0001 | 0x8000 | 0x4000 } } },
      new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { mouseData = unchecked((uint)delta), dwFlags = flag } } },
    };
    SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
  }

  public static void TypeUnicode(string text) {
    if (string.IsNullOrEmpty(text)) return;
    var list = new List<INPUT>(text.Length * 2);
    foreach (char ch in text) {
      if (ch == '\r') continue;
      if (ch == '\n') {
        list.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wVk = 0x0D } } });
        list.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wVk = 0x0D, dwFlags = 0x0002 } } });
        continue;
      }
      list.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = 0x0004 } } });
      list.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = 0x0004 | 0x0002 } } });
    }
    if (list.Count > 0) SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }

  // Page Up/Down, End, Home, arrows, Insert and Delete need the extended flag. Without it Windows
  // reads them as numpad keys and drops Shift while NumLock is on.
  static uint ExtendedFlag(ushort vk) {
    return ((vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E) ? 0x0001u : 0u;
  }

  public static void SendKeyChord(ushort[] vks) {
    if (vks == null || vks.Length == 0) return;
    var list = new List<INPUT>(vks.Length * 2);
    for (int i = 0; i < vks.Length; i++) {
      list.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wVk = vks[i], dwFlags = ExtendedFlag(vks[i]) } } });
    }
    for (int i = vks.Length - 1; i >= 0; i--) {
      list.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wVk = vks[i], dwFlags = ExtendedFlag(vks[i]) | 0x0002 } } });
    }
    SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }

  public static List<IntPtr> ListTopWindows() {
    var result = new List<IntPtr>();
    EnumWindows((hWnd, lParam) => {
      if (IsWindowVisible(hWnd) && GetWindowTextLengthW(hWnd) > 0) {
        result.Add(hWnd);
      }
      return true;
    }, IntPtr.Zero);
    return result;
  }
}
`;

const VK_MAP: Record<string, number> = {
  ctrl: 0x11,
  control: 0x11,
  alt: 0x12,
  option: 0x12,
  shift: 0x10,
  win: 0x5b,
  super: 0x5b,
  meta: 0x5b,
  cmd: 0x11,
  command: 0x11,
  enter: 0x0d,
  return: 0x0d,
  esc: 0x1b,
  escape: 0x1b,
  tab: 0x09,
  space: 0x20,
  backspace: 0x08,
  del: 0x2e,
  delete: 0x2e,
  home: 0x24,
  end: 0x23,
  pageup: 0x21,
  pagedown: 0x22,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  f1: 0x70,
  f2: 0x71,
  f3: 0x72,
  f4: 0x73,
  f5: 0x74,
  f6: 0x75,
  f7: 0x76,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b,
};

/**
 * Empties the focused field. Ctrl+A does nothing in classic multi-line text boxes, so also
 * select from the start (Ctrl+Home) to the end (Ctrl+Shift+End) before BackSpace.
 */
const WINDOWS_CLEAR_FIELD = [[0x11, 0x41], [0x11, 0x24], [0x11, 0x10, 0x23], [0x08]]
  .map((keys) => `[SayDoneWin32]::SendKeyChord([uint16[]]@(${keys.join(", ")})); Start-Sleep -Milliseconds 40`)
  .join("; ");

/**
 * Maps a human-readable hotkey string (e.g. "Ctrl+Shift+S", "Enter", "Alt+F4")
 * to Windows Virtual-Key codes for SendInput.
 */
export function parseWindowsHotkeyVks(keys: string): number[] {
  const parts = keys
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error("Empty hotkey string.");
  }
  return parts.map((part) => {
    const lower = part.toLowerCase();
    if (VK_MAP[lower] !== undefined) return VK_MAP[lower];
    if (part.length === 1) {
      const code = part.toUpperCase().charCodeAt(0);
      if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a)) {
        return code;
      }
    }
    throw new Error(`Unsupported Windows hotkey token: "${part}"`);
  });
}

function psPrelude(needUia = false): string {
  const uia = needUia
    ? "Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase;"
    : "";
  return [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::InputEncoding = [System.Text.Encoding]::UTF8",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    uia,
    `Add-Type -TypeDefinition @'
${WIN32_CSHARP}
'@`,
  ]
    .filter(Boolean)
    .join("\n");
}

function parseJsonLine<T>(stdout: string): T {
  const trimmed = stdout.trim();
  const idx = trimmed.lastIndexOf("\n");
  const candidate = idx >= 0 ? trimmed.slice(idx + 1).trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return JSON.parse(trimmed) as T;
  }
}

export class WindowsNativeUiAdapter implements NativeUiAdapter {
  public readonly platform: NodeJS.Platform = "win32";
  public readonly backend = "windows-uia-sendinput";
  private runProc: WindowsProcessRunner;
  private cachedAvail?: NativeAdapterAvailability;

  constructor(options?: { runProcess?: WindowsProcessRunner }) {
    this.runProc = options?.runProcess ?? defaultWindowsProcessRunner;
  }

  public lastError?: string;

  private async runPs(
    script: string,
    options?: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<string> {
    // Execute via a UTF-8-with-BOM temp .ps1 file so multi-line C# here-strings,
    // Cyrillic/Unicode strings, and large UIA scripts never hit Windows' 32KB CreateProcess
    // command-line limit or PowerShell 5.1 stdin/encoding quirks.
    const tmpFile = path.join(os.tmpdir(), `saydone-ps-${process.pid}-${crypto.randomUUID()}.ps1`);
    fs.writeFileSync(tmpFile, `\uFEFF${script}`, "utf8");
    try {
      const { stdout } = await this.runProc(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", tmpFile],
        {
          signal: options?.signal,
          timeoutMs: options?.timeoutMs ?? 15000,
        },
      );
      this.lastError = undefined;
      return stdout;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      try {
        fs.unlinkSync(tmpFile);
      } catch {
        // ignore cleanup error
      }
    }
  }

  public async isAvailable(signal?: AbortSignal): Promise<NativeAdapterAvailability> {
    if (this.cachedAvail) return this.cachedAvail;
    try {
      const out = await this.runPs(
        "Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; Write-Output 'UIA_OK'",
        { signal, timeoutMs: 8000 },
      );
      const ok = out.includes("UIA_OK");
      this.cachedAvail = {
        available: ok,
        backend: this.backend,
        platform: "win32",
        reason: ok ? undefined : "Windows UI Automation assemblies could not be loaded.",
        capabilities: {
          windowInfo: ok,
          accessibilityTree: ok,
          inputControl: ok,
        },
      };
      return this.cachedAvail;
    } catch (err) {
      return {
        available: false,
        backend: this.backend,
        platform: "win32",
        reason: `Windows UI Automation unavailable: ${err instanceof Error ? err.message : String(err)}`,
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
      const script = `
${psPrelude(false)}
[SayDoneWin32]::SetProcessDPIAware() | Out-Null
$hwnd = [SayDoneWin32]::GetForegroundWindow()
if ($hwnd -eq [IntPtr]::Zero) { Write-Output 'null'; exit 0 }
$title = [SayDoneWin32]::GetTitle($hwnd)
$rect = New-Object SayDoneWin32+RECT
[SayDoneWin32]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
[uint32]$wpid = 0
[SayDoneWin32]::GetWindowThreadProcessId($hwnd, [ref]$wpid) | Out-Null
$procName = ""
try { $procName = (Get-Process -Id $wpid -ErrorAction Stop).ProcessName } catch {}
$scale = [SayDoneWin32]::GetScale($hwnd)
$selfElev = [SayDoneWin32]::IsSelfElevated()
$targetElev = $false
if ($wpid -gt 0 -and -not $selfElev) {
  $targetElev = [SayDoneWin32]::IsProcessElevated($wpid)
}
$obj = [ordered]@{
  id = "$($hwnd.ToInt64())"
  title = $title
  appName = if ($procName) { $procName } else { $title }
  wmClass = $procName
  pid = [int]$wpid
  bounds = [ordered]@{
    x = [int]$rect.Left
    y = [int]$rect.Top
    width = [int][Math]::Max(1, $rect.Right - $rect.Left)
    height = [int][Math]::Max(1, $rect.Bottom - $rect.Top)
  }
  scaleFactor = $scale
  focused = $true
  isElevated = $targetElev
}
Write-Output ($obj | ConvertTo-Json -Compress)
`;
      const stdout = await this.runPs(script, { signal, timeoutMs: 8000 });
      const parsed = parseJsonLine<NativeWindowInfo | null>(stdout);
      return parsed;
    } catch (err) {
      if (signal?.aborted) throw err;
      return null;
    }
  }

  public async listWindows(signal?: AbortSignal): Promise<NativeWindowInfo[]> {
    try {
      const script = `
${psPrelude(false)}
[SayDoneWin32]::SetProcessDPIAware() | Out-Null
$handles = [SayDoneWin32]::ListTopWindows()
$items = @()
foreach ($h in $handles) {
  $title = [SayDoneWin32]::GetTitle($h)
  if (-not $title) { continue }
  $rect = New-Object SayDoneWin32+RECT
  [SayDoneWin32]::GetWindowRect($h, [ref]$rect) | Out-Null
  $w = $rect.Right - $rect.Left
  $ht = $rect.Bottom - $rect.Top
  if ($w -le 10 -or $ht -le 10) { continue }
  [uint32]$wpid = 0
  [SayDoneWin32]::GetWindowThreadProcessId($h, [ref]$wpid) | Out-Null
  $procName = ""
  try { $procName = (Get-Process -Id $wpid -ErrorAction SilentlyContinue).ProcessName } catch {}
  $items += [ordered]@{
    id = "$($h.ToInt64())"
    title = $title
    appName = if ($procName) { $procName } else { $title }
    wmClass = $procName
    pid = [int]$wpid
    bounds = [ordered]@{ x = [int]$rect.Left; y = [int]$rect.Top; width = [int]$w; height = [int]$ht }
    scaleFactor = [SayDoneWin32]::GetScale($h)
  }
}
Write-Output (ConvertTo-Json -InputObject @($items) -Compress)
`;
      const stdout = await this.runPs(script, { signal, timeoutMs: 8000 });
      const parsed = parseJsonLine<NativeWindowInfo[]>(stdout);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      if (signal?.aborted) throw err;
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

    const script = `
${psPrelude(false)}
$h = [IntPtr]::new([Int64]${match.id})
if ([SayDoneWin32]::IsIconic($h)) { [SayDoneWin32]::ShowWindow($h, 9) | Out-Null }
# Windows lets only the program in front hand the front to another window, so this joins its input for a moment.
$front = [SayDoneWin32]::GetForegroundWindow()
$frontPid = [uint32]0
$frontThread = if ($front -ne [IntPtr]::Zero) { [SayDoneWin32]::GetWindowThreadProcessId($front, [ref]$frontPid) } else { 0 }
$me = [SayDoneWin32]::GetCurrentThreadId()
$joined = $false
if ($frontThread -ne 0 -and $frontThread -ne $me -and $front -ne $h) { $joined = [SayDoneWin32]::AttachThreadInput($me, $frontThread, $true) }
[SayDoneWin32]::BringWindowToTop($h) | Out-Null
[SayDoneWin32]::SetForegroundWindow($h) | Out-Null
if ($joined) { [SayDoneWin32]::AttachThreadInput($me, $frontThread, $false) | Out-Null }
Start-Sleep -Milliseconds 120
Write-Output 'OK'
`;
    await this.runPs(script, { signal, timeoutMs: 6000 });
    return (await this.getActiveWindow(signal)) ?? match;
  }

  public async getElementTree(options?: {
    windowId?: string;
    maxNodes?: number;
    signal?: AbortSignal;
  }): Promise<NativeElementTreeResult> {
    const active = await this.getActiveWindow(options?.signal);
    if (!active) {
      throw new Error("Blocked (fail-closed): cannot determine active Windows window.");
    }
    if (active.isElevated) {
      throw new Error(
        `Blocked (fail-closed): active window "${active.title || active.appName}" is running as Administrator (elevated). Windows UIPI prevents non-elevated automation.`,
      );
    }

    const maxNodes = Math.min(200, Math.max(10, options?.maxNodes ?? 120));
    const hwndStr = options?.windowId ?? active.id;

    const script = `
${psPrelude(true)}
$hwnd = [IntPtr]::new([Int64]${hwndStr})
$root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
if ($null -eq $root) {
  Write-Output '{"elements":[],"passwordBounds":[],"hasUnmaskable":false}'
  exit 0
}
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$elements = New-Object System.Collections.ArrayList
$pwBounds = New-Object System.Collections.ArrayList
$hasUnmaskable = $false
$maxNodes = ${maxNodes}

function Norm-Role([string]$raw) {
  switch ($raw) {
    'ControlType.Button' { return 'button' }
    'ControlType.Edit' { return 'text' }
    'ControlType.Document' { return 'text' }
    'ControlType.MenuItem' { return 'menu_item' }
    'ControlType.CheckBox' { return 'checkbox' }
    'ControlType.RadioButton' { return 'radio' }
    'ControlType.TabItem' { return 'tab' }
    'ControlType.ListItem' { return 'list_item' }
    'ControlType.TreeItem' { return 'list_item' }
    'ControlType.ComboBox' { return 'combobox' }
    'ControlType.Hyperlink' { return 'link' }
    'ControlType.Text' { return 'label' }
    default { return ($raw -replace '^ControlType\\.', '').ToLowerInvariant() }
  }
}

$queue = New-Object System.Collections.Queue
$queue.Enqueue(@($root, 0))
while ($queue.Count -gt 0 -and $elements.Count -lt $maxNodes) {
  $pair = $queue.Dequeue()
  $node = $pair[0]
  $depth = [int]$pair[1]
  if ($depth -gt 12) { continue }
  try {
    $cur = $node.Current
    $rawRole = $cur.ControlType.ProgrammaticName
    $role = Norm-Role $rawRole
    $isPw = [bool]$cur.IsPassword
    $name = if ($cur.Name) { $cur.Name.Trim() } else { '' }
    $autoId = if ($cur.AutomationId) { $cur.AutomationId.Trim() } else { '' }
    $nh = 0
    try { $nh = [int64]$cur.NativeWindowHandle } catch {}
    $win32Val = $null
    if ($nh -ne 0) {
      $nhPtr = [IntPtr]::new($nh)
      $wcls = [SayDoneWin32]::GetClassName($nhPtr).ToUpperInvariant()
      if (-not $isPw -and [SayDoneWin32]::IsPasswordControl($nhPtr)) { $isPw = $true }
      if ($role -eq 'pane' -or $role -eq 'custom') {
        if ($wcls -match 'EDIT|RICHEDIT') { $role = 'text' }
        elseif ($wcls -match 'BUTTON') { $role = 'button' }
        elseif ($wcls -match 'STATIC') { $role = 'label' }
        elseif ($wcls -match 'COMBOBOX') { $role = 'combobox' }
        elseif ($wcls -match 'LISTBOX') { $role = 'list_item' }
      }
      if (-not $isPw -and -not $name -and ($role -eq 'button' -or $role -eq 'label')) {
        $wt = [SayDoneWin32]::GetControlText($nhPtr, 120).Trim()
        if ($wt) { $name = $wt }
      }
      if (-not $isPw -and $role -eq 'text') {
        $win32Val = [SayDoneWin32]::GetControlText($nhPtr, 200)
      }
    }
    if ($isPw) { $role = 'password' }
    $isSens = $isPw -or (($name + ' ' + $autoId) -match '(?i)\\b(password|passcode|pin|cvv|cvc|otp|2fa)\\b|\\b(?:парол|пин-?код|пін-?код|номер (?:карты|картки)|код (?:подтверждения|підтвердження))')

    $r = $cur.BoundingRectangle
    $hasRect = (-not [double]::IsInfinity($r.X)) -and (-not [double]::IsNaN($r.X)) -and ($r.Width -gt 0) -and ($r.Height -gt 0)
    $bx = if ($hasRect) { [int][Math]::Round($r.X) } else { 0 }
    $by = if ($hasRect) { [int][Math]::Round($r.Y) } else { 0 }
    $bw = if ($hasRect) { [int][Math]::Round($r.Width) } else { 0 }
    $bh = if ($hasRect) { [int][Math]::Round($r.Height) } else { 0 }

    if ($isPw) {
      if ($hasRect) {
        [void]$pwBounds.Add([ordered]@{ x = $bx; y = $by; width = $bw; height = $bh })
      } else {
        $hasUnmaskable = $true
      }
    }

    $actions = @()
    $val = $null
    try {
      $pats = $node.GetSupportedPatterns()
      foreach ($p in $pats) {
        if ($p.Id -eq [System.Windows.Automation.InvokePattern]::Pattern.Id) { $actions += 'invoke' }
        elseif ($p.Id -eq [System.Windows.Automation.ValuePattern]::Pattern.Id) {
          $actions += 'set_value'
          if (-not $isSens) {
            $vp = $node.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
            $vstr = $vp.Current.Value
            if ($null -ne $vstr) { $val = $vstr.Substring(0, [Math]::Min(200, $vstr.Length)) }
          }
        } elseif ($p.Id -eq [System.Windows.Automation.TextPattern]::Pattern.Id -and -not $isSens -and $null -eq $val -and $role -eq 'text') {
          $tp = $node.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
          $tstr = $tp.DocumentRange.GetText(200)
          if ($null -ne $tstr) { $val = $tstr }
        }
      }
    } catch {}

    if (-not $isSens -and $null -eq $val -and $null -ne $win32Val) { $val = $win32Val }
    $rid = ""
    try { $rid = ($node.GetRuntimeId() -join ',') } catch {}

    if ($hasRect -and ($name -or $autoId -or $role -in @('button','text','password','menu_item','checkbox','tab','list_item','combobox','link'))) {
      [void]$elements.Add([ordered]@{
        id = "el_$($elements.Count + 1)"
        name = if ($name) { $name } else { $autoId }
        role = $role
        rawRole = $rawRole
        value = $val
        description = $autoId
        bounds = [ordered]@{ x = $bx; y = $by; width = $bw; height = $bh }
        states = @(if ($cur.IsEnabled) { 'enabled' } else { 'disabled' })
        isPassword = $isPw
        isSensitive = $isSens
        actions = @($actions)
        source = 'uia'
        nativeRef = $rid
      })
    }

    $child = $walker.GetFirstChild($node)
    $childCount = 0
    while ($null -ne $child -and $childCount -lt 80) {
      $queue.Enqueue(@($child, $depth + 1))
      $child = $walker.GetNextSibling($child)
      $childCount++
    }
  } catch {}
}

if ($elements.Count -eq 0) {
  try {
    $desc = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    for ($i = 0; $i -lt $desc.Count -and $elements.Count -lt $maxNodes; $i++) {
      try {
        $n = $desc.Item($i)
        $c = $n.Current
        $rawR = $c.ControlType.ProgrammaticName
        $rl = Norm-Role $rawR
        $ipw = [bool]$c.IsPassword
        if ($ipw) { $rl = 'password' }
        $nm = if ($c.Name) { $c.Name.Trim() } else { '' }
        $aid = if ($c.AutomationId) { $c.AutomationId.Trim() } else { '' }
        $isS = $ipw -or (($nm + ' ' + $aid) -match '(?i)\\b(password|passcode|pin|cvv|cvc|otp|2fa)\\b|\\b(?:парол|пин-?код|пін-?код|номер (?:карты|картки)|код (?:подтверждения|підтвердження))')
        $rr = $c.BoundingRectangle
        $hr = (-not [double]::IsInfinity($rr.X)) -and (-not [double]::IsNaN($rr.X)) -and ($rr.Width -gt 0) -and ($rr.Height -gt 0)
        if ($ipw -and -not $hr) { $hasUnmaskable = $true }
        if ($ipw -and $hr) { [void]$pwBounds.Add([ordered]@{ x = [int][Math]::Round($rr.X); y = [int][Math]::Round($rr.Y); width = [int][Math]::Round($rr.Width); height = [int][Math]::Round($rr.Height) }) }
        $acts = @()
        $vv = $null
        try {
          foreach ($pp in $n.GetSupportedPatterns()) {
            if ($pp.Id -eq [System.Windows.Automation.InvokePattern]::Pattern.Id) { $acts += 'invoke' }
            elseif ($pp.Id -eq [System.Windows.Automation.ValuePattern]::Pattern.Id) {
              $acts += 'set_value'
              if (-not $isS) { $vv = $n.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value }
            }
          }
        } catch {}
        $rrid = ""
        try { $rrid = ($n.GetRuntimeId() -join ',') } catch {}
        if ($hr -and ($nm -or $aid -or $rl -in @('button','text','password','menu_item','checkbox','tab','list_item','combobox','link'))) {
          [void]$elements.Add([ordered]@{
            id = "el_$($elements.Count + 1)"
            name = if ($nm) { $nm } else { $aid }
            role = $rl
            rawRole = $rawR
            value = $vv
            description = $aid
            bounds = [ordered]@{ x = [int][Math]::Round($rr.X); y = [int][Math]::Round($rr.Y); width = [int][Math]::Round($rr.Width); height = [int][Math]::Round($rr.Height) }
            states = @(if ($c.IsEnabled) { 'enabled' } else { 'disabled' })
            isPassword = $ipw
            isSensitive = $isS
            actions = @($acts)
            source = 'uia'
            nativeRef = $rrid
          })
        }
      } catch {}
    }
  } catch {}
}

$out = [ordered]@{
  elements = @($elements)
  passwordBounds = @($pwBounds)
  hasUnmaskable = $hasUnmaskable
}
Write-Output ($out | ConvertTo-Json -Depth 5 -Compress)
`;

    const stdout = await this.runPs(script, { signal: options?.signal, timeoutMs: 14000 });
    const parsed = parseJsonLine<{
      elements: NativeUiElement[];
      passwordBounds: BoundingBox[];
      hasUnmaskable: boolean;
    }>(stdout);

    return {
      window: active,
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      source: parsed.elements && parsed.elements.length > 0 ? "uia" : "window-only",
      atSpiAvailable: true,
      passwordFieldBounds: Array.isArray(parsed.passwordBounds) ? parsed.passwordBounds : [],
      hasUnmaskablePasswordField: Boolean(parsed.hasUnmaskable),
    };
  }

  public async clickElement(
    element: NativeUiElement,
    signal?: AbortSignal,
  ): Promise<{ method: "uia-invoke" | "sendinput"; point: { x: number; y: number } }> {
    const cx = Math.round(element.bounds.x + element.bounds.width / 2);
    const cy = Math.round(element.bounds.y + element.bounds.height / 2);

    // Prefer native UIA InvokePattern when the control supports it
    if (element.actions.includes("invoke") && (element.nativeRef || element.name)) {
      const refB64 = Buffer.from(element.nativeRef ?? "", "utf8").toString("base64");
      const nameB64 = Buffer.from(element.name ?? "", "utf8").toString("base64");
      const script = `
${psPrelude(true)}
$hwnd = [SayDoneWin32]::GetForegroundWindow()
$root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
$targetRef = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${refB64}'))
$targetName = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${nameB64}'))
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$q = New-Object System.Collections.Queue
$q.Enqueue($root)
$found = $null
$seen = 0
while ($q.Count -gt 0 -and $seen -lt 250) {
  $n = $q.Dequeue(); $seen++
  try {
    $rid = ($n.GetRuntimeId() -join ',')
    if ($targetRef -and $rid -eq $targetRef) { $found = $n; break }
    if (-not $targetRef -and $targetName -and $n.Current.Name -eq $targetName) { $found = $n; break }
    $c = $walker.GetFirstChild($n)
    while ($null -ne $c) { $q.Enqueue($c); $c = $walker.GetNextSibling($c) }
  } catch {}
}
if ($null -ne $found) {
  $inv = $found.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
  $inv.Invoke()
  Write-Output 'INVOKED'
} else {
  Write-Output 'FALLBACK'
}
`;
      try {
        const out = await this.runPs(script, { signal, timeoutMs: 8000 });
        if (out.includes("INVOKED")) {
          return { method: "uia-invoke", point: { x: cx, y: cy } };
        }
      } catch {
        // Fall through to SendInput click
      }
    }

    await this.clickPoint(cx, cy, { signal });
    return { method: "sendinput", point: { x: cx, y: cy } };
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
    const btn = options?.button ?? "left";
    const dbl = options?.doubleClick ? "$true" : "$false";
    const script = `
${psPrelude(false)}
[SayDoneWin32]::MoveAndClick(${Math.round(x)}, ${Math.round(y)}, '${btn}', ${dbl})
`;
    await this.runPs(script, { signal: options?.signal, timeoutMs: 6000 });
  }

  public async drag(
    from: { x: number; y: number },
    to: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) throw new Error("Aborted by user stop.");
    const points = [from.x, from.y, to.x, to.y].map((v) => Math.round(v)).join(", ");
    try {
      await this.runPs(`\n${psPrelude(false)}\n[SayDoneWin32]::Drag(${points})\n`, { signal, timeoutMs: 8000 });
    } catch (err) {
      await this.runPs(`\n${psPrelude(false)}\n[SayDoneWin32]::ReleaseLeft()\n`, { timeoutMs: 6000 }).catch(() => {});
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

    const textB64 = Buffer.from(text, "utf8").toString("base64");

    // Prefer UIA ValuePattern.SetValue when clearing/setting an editable non-password ValuePattern control
    if (
      options?.element &&
      !options.element.isPassword &&
      options.element.actions.includes("set_value") &&
      (options.clearFirst || options.element.nativeRef)
    ) {
      const refB64 = Buffer.from(options.element.nativeRef ?? "", "utf8").toString("base64");
      const script = `
${psPrelude(true)}
$hwnd = [SayDoneWin32]::GetForegroundWindow()
$root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
$targetRef = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${refB64}'))
$valText = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${textB64}'))
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$q = New-Object System.Collections.Queue
$q.Enqueue($root)
$found = $null; $seen = 0
while ($q.Count -gt 0 -and $seen -lt 250) {
  $n = $q.Dequeue(); $seen++
  try {
    $rid = ($n.GetRuntimeId() -join ',')
    if ($targetRef -and $rid -eq $targetRef) { $found = $n; break }
    $c = $walker.GetFirstChild($n)
    while ($null -ne $c) { $q.Enqueue($c); $c = $walker.GetNextSibling($c) }
  } catch {}
}
if ($null -ne $found -and -not $found.Current.IsPassword) {
  $vp = $found.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  if (-not $vp.Current.IsReadOnly) {
    $found.SetFocus()
    $vp.SetValue($valText)
    ${options.pressEnter ? "[SayDoneWin32]::SendKeyChord([uint16[]]@(0x0D))" : ""}
    Write-Output 'SET_OK'
    exit 0
  }
}
Write-Output 'FALLBACK'
`;
      try {
        const out = await this.runPs(script, { signal: options?.signal, timeoutMs: 8000 });
        if (out.includes("SET_OK")) return;
      } catch {
        // Fall through to SendInput Unicode typing
      }
    }

    // Fallback: click target to focus, optionally clear it, then SendInput KEYEVENTF_UNICODE
    if (options?.element) {
      const cx = Math.round(options.element.bounds.x + options.element.bounds.width / 2);
      const cy = Math.round(options.element.bounds.y + options.element.bounds.height / 2);
      await this.clickPoint(cx, cy, { signal: options.signal });
    } else if (options?.point) {
      await this.clickPoint(options.point.x, options.point.y, { signal: options.signal });
    }

    const script = `
${psPrelude(false)}
${options?.clearFirst ? WINDOWS_CLEAR_FIELD : ""}
$txt = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${textB64}'))
[SayDoneWin32]::TypeUnicode($txt)
${options?.pressEnter ? "Start-Sleep -Milliseconds 30; [SayDoneWin32]::SendKeyChord([uint16[]]@(0x0D))" : ""}
`;
    await this.runPs(script, { signal: options?.signal, timeoutMs: 10000 });
  }

  public async scroll(
    direction: "up" | "down" | "left" | "right",
    amount = 5,
    point?: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void> {
    const px = Math.round(point?.x ?? 200);
    const py = Math.round(point?.y ?? 200);
    const steps = Math.max(1, Math.min(30, Math.round(amount)));
    const script = `
${psPrelude(false)}
[SayDoneWin32]::ScrollWheel(${px}, ${py}, '${direction}', ${steps})
`;
    await this.runPs(script, { signal, timeoutMs: 6000 });
  }

  public async pressHotkey(keys: string, signal?: AbortSignal): Promise<void> {
    const vks = parseWindowsHotkeyVks(keys);
    const vkList = vks.map((v) => `0x${v.toString(16)}`).join(", ");
    const script = `
${psPrelude(false)}
[SayDoneWin32]::SendKeyChord([uint16[]]@(${vkList}))
`;
    await this.runPs(script, { signal, timeoutMs: 6000 });
  }

  public async captureWindowFingerprint(
    window: NativeWindowInfo,
    signal?: AbortSignal,
  ): Promise<string | null> {
    try {
      const x = Math.max(0, Math.round(window.bounds.x));
      const y = Math.max(0, Math.round(window.bounds.y));
      const w = Math.max(16, Math.round(window.bounds.width));
      const h = Math.max(16, Math.round(window.bounds.height));
      const script = `
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap(${w}, ${h})
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen(${x}, ${y}, 0, 0, $bmp.Size)
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$sha = [System.Security.Cryptography.SHA256]::Create()
$hash = $sha.ComputeHash($ms.ToArray())
$g.Dispose(); $bmp.Dispose(); $ms.Dispose()
Write-Output ([BitConverter]::ToString($hash).Replace('-','').ToLowerInvariant().Substring(0,16))
`;
      const out = await this.runPs(script, { signal, timeoutMs: 6000 });
      const hex = out.trim();
      return /^[0-9a-f]{16}$/.test(hex) ? hex : null;
    } catch {
      return null;
    }
  }
}

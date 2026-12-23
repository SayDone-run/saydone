import type { BoundingBox } from "../../shared/types";

export interface NativeWindowInfo {
  id: string;
  title: string;
  appName: string;
  wmClass?: string;
  pid?: number;
  bounds: BoundingBox;
  scaleFactor: number;
  focused?: boolean;
  /** True on Windows when target process runs elevated (UIPI blocks non-elevated input). */
  isElevated?: boolean;
}

export interface NativeUiElement {
  id: string;
  name: string;
  role: string;
  rawRole?: string;
  /** Never populated for password or sensitive fields. */
  value?: string;
  description?: string;
  bounds: BoundingBox;
  states: string[];
  isPassword: boolean;
  isSensitive: boolean;
  actions: string[];
  source: "at-spi" | "uia" | "ax" | "vision";
  /** Platform-native element handle/runtime ID (e.g. Windows UIA RuntimeId). */
  nativeRef?: string;
  /** Name of the nearest named group around it, such as a card or a table row. */
  within?: string;
}

export interface NativeElementTreeResult {
  window: NativeWindowInfo;
  elements: NativeUiElement[];
  source: "at-spi" | "uia" | "ax" | "window-only";
  atSpiAvailable: boolean;
  atSpiReason?: string;
  passwordFieldBounds: BoundingBox[];
  hasUnmaskablePasswordField?: boolean;
}

export interface NativeAdapterAvailability {
  available: boolean;
  backend: string;
  platform: NodeJS.Platform;
  reason?: string;
  capabilities: {
    windowInfo: boolean;
    accessibilityTree: boolean;
    inputControl: boolean;
  };
}

export interface NativeUiAdapter {
  readonly platform: NodeJS.Platform;
  readonly backend: string;

  isAvailable(signal?: AbortSignal): Promise<NativeAdapterAvailability>;
  getActiveWindow(signal?: AbortSignal): Promise<NativeWindowInfo | null>;
  listWindows(signal?: AbortSignal): Promise<NativeWindowInfo[]>;
  focusWindow(query: string, signal?: AbortSignal): Promise<NativeWindowInfo | null>;
  getElementTree(options?: {
    windowId?: string;
    maxNodes?: number;
    signal?: AbortSignal;
  }): Promise<NativeElementTreeResult>;
  clickElement(
    element: NativeUiElement,
    signal?: AbortSignal,
  ): Promise<{
    method: "at-spi-action" | "xdotool" | "uia-invoke" | "sendinput" | "ax-press" | "cgevent";
    point: { x: number; y: number };
  }>;
  clickPoint(
    x: number,
    y: number,
    options?: {
      button?: "left" | "right" | "middle";
      doubleClick?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<void>;
  /** Presses the left button at `from`, moves to `to` and releases. The button is always released. */
  drag(
    from: { x: number; y: number },
    to: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void>;
  typeText(
    text: string,
    options?: {
      element?: NativeUiElement;
      point?: { x: number; y: number };
      pressEnter?: boolean;
      clearFirst?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<void>;
  scroll(
    direction: "up" | "down" | "left" | "right",
    amount?: number,
    point?: { x: number; y: number },
    signal?: AbortSignal,
  ): Promise<void>;
  pressHotkey(keys: string, signal?: AbortSignal): Promise<void>;
  /** Scrolls a control into view. False when the program cannot do it. */
  revealElement?(element: NativeUiElement, signal?: AbortSignal): Promise<boolean>;
  captureWindowFingerprint?(
    window: NativeWindowInfo,
    signal?: AbortSignal,
  ): Promise<string | null>;
}

/**
 * Matches native UI elements by optional name and/or role, ranked by exactness.
 */
export function findMatchingNativeElements(
  elements: NativeUiElement[],
  query: { name?: string; role?: string; elementId?: string },
): NativeUiElement[] {
  if (query.elementId) {
    const exact = elements.find((el) => el.id === query.elementId);
    return exact ? [exact] : [];
  }

  const nameNeedle = (query.name ?? "").trim().toLowerCase();
  const roleNeedle = (query.role ?? "").trim().toLowerCase();

  const scored: Array<{ el: NativeUiElement; score: number }> = [];

  for (const el of elements) {
    const elRole = el.role.toLowerCase();
    const elRawRole = (el.rawRole ?? "").toLowerCase();
    if (roleNeedle && elRole !== roleNeedle && !elRole.includes(roleNeedle) && !elRawRole.includes(roleNeedle)) {
      continue;
    }

    if (!nameNeedle) {
      scored.push({ el, score: 1 });
      continue;
    }

    const elName = el.name.toLowerCase();
    const elDesc = (el.description ?? "").toLowerCase();
    if (elName === nameNeedle) {
      scored.push({ el, score: 100 });
    } else if (elName.startsWith(nameNeedle)) {
      scored.push({ el, score: 75 });
    } else if (elName.includes(nameNeedle)) {
      scored.push({ el, score: 50 });
    } else if (elDesc.includes(nameNeedle)) {
      scored.push({ el, score: 25 });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.el);
}

/**
 * Honest stub adapter for platforms whose native accessibility/input backend
 * has not been implemented yet (macOS AX/CGEvent and Windows UIA are planned next).
 * Always reports unavailable and never pretends success.
 */
export class UnsupportedNativeUiAdapter implements NativeUiAdapter {
  public readonly platform: NodeJS.Platform;
  public readonly backend: string;
  private readonly message: string;

  constructor(platform: NodeJS.Platform) {
    this.platform = platform;
    if (platform === "darwin") {
      this.backend = "macos-ax-unavailable";
      this.message =
        "Native app UI control via macOS Accessibility (AXUIElement/CGEvent) is not available yet on this build.";
    } else if (platform === "win32") {
      this.backend = "windows-uia-unavailable";
      this.message =
        "Native app UI control via Windows UI Automation (UIA) is not available yet on this build.";
    } else {
      this.backend = `${platform}-native-unavailable`;
      this.message = `Native app UI control is not available on platform "${platform}".`;
    }
  }

  public async isAvailable(): Promise<NativeAdapterAvailability> {
    return {
      available: false,
      backend: this.backend,
      platform: this.platform,
      reason: this.message,
      capabilities: {
        windowInfo: false,
        accessibilityTree: false,
        inputControl: false,
      },
    };
  }

  public async getActiveWindow(): Promise<NativeWindowInfo | null> {
    return null;
  }

  public async listWindows(): Promise<NativeWindowInfo[]> {
    return [];
  }

  public async focusWindow(): Promise<NativeWindowInfo | null> {
    throw new Error(this.message);
  }

  public async getElementTree(): Promise<NativeElementTreeResult> {
    throw new Error(this.message);
  }

  public async clickElement(): Promise<{ method: "at-spi-action" | "xdotool"; point: { x: number; y: number } }> {
    throw new Error(this.message);
  }

  public async drag(): Promise<void> {
    throw new Error(this.message);
  }

  public async clickPoint(): Promise<void> {
    throw new Error(this.message);
  }

  public async typeText(): Promise<void> {
    throw new Error(this.message);
  }

  public async scroll(): Promise<void> {
    throw new Error(this.message);
  }

  public async pressHotkey(): Promise<void> {
    throw new Error(this.message);
  }
}

import type {
  BoundingBox,
  DryRunPlanEntry,
  TargetHighlightPayload,
} from "../../shared/types";
import type { CdpBrowserEngine } from "../browser/cdpEngine";
import { resolveActionTier, type ExecutionResult, type ToolCallInput } from "../os/engine";

const READ_ONLY_TOOLS = new Set([
  "browser_snapshot",
  "browser_read_page",
  "browser_form_read",
  "browser_list_tabs",
  "active_window_read",
  "fs_list",
  "fs_search",
  "fs_read_preview",
  "clipboard_read",
  "screen_vision_inspect",
]);

/**
 * Returns true only for strictly read-only observation tools that cannot mutate
 * page state, files, clipboard, or external services.
 */
export function isReadOnlyTool(tool: string): boolean {
  return READ_ONLY_TOOLS.has(tool.trim().toLowerCase());
}

export class DryRunController {
  private enabled = false;
  private plan: DryRunPlanEntry[] = [];

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = Boolean(enabled);
  }

  public clearPlan(): void {
    this.plan = [];
  }

  public getPlan(): DryRunPlanEntry[] {
    return [...this.plan];
  }

  /**
   * Simulates a mutating tool in Dry Run mode:
   * - For browser_click / browser_type, inspects and highlights the target without clicking or typing.
   * - For navigation, file writes, sends, or OS mutations, records the planned step without executing.
   */
  public async simulateTool(
    input: ToolCallInput,
    deps?: {
      browserEngine?: CdpBrowserEngine;
      onHighlight?: (payload: TargetHighlightPayload) => void;
    },
  ): Promise<ExecutionResult> {
    const tool = input.tool.trim().toLowerCase();
    const tier = resolveActionTier(tool, false);
    let targetLabel = input.target ?? "";
    let highlighted = false;
    let bbox: BoundingBox | undefined;

    if ((tool === "browser_click" || tool === "browser_type") && deps?.browserEngine) {
      const rawTarget =
        typeof input.payload.target === "number" || typeof input.payload.target === "string"
          ? input.payload.target
          : String(input.payload.selector ?? input.payload.id ?? "");
      if (rawTarget !== "") {
        try {
          const info = await deps.browserEngine.highlightTargetOnly(
            rawTarget,
            tool === "browser_click" ? "Dry run: would click" : "Dry run: would type",
          );
          targetLabel = info.label || String(rawTarget);
          highlighted = info.highlighted;
          bbox = info.bbox;
        } catch {
          targetLabel = String(rawTarget);
        }
      }
    } else if (tool === "browser_navigate" || tool === "url_open") {
      targetLabel = String(input.payload.url ?? input.target ?? "");
    } else if (!targetLabel) {
      targetLabel = String(input.payload.path ?? input.payload.selector ?? input.payload.target ?? tool);
    }

    const summary =
      tool === "browser_click"
        ? `Dry run: would click "${targetLabel}" (no click performed)`
        : tool === "browser_type"
          ? `Dry run: would type into "${targetLabel}" (no typing performed)`
          : tool === "browser_navigate" || tool === "url_open"
            ? `Dry run: would navigate to ${targetLabel} (no navigation performed)`
            : `Dry run: would run ${tool} on ${targetLabel} (no change performed)`;

    const entry: DryRunPlanEntry = {
      id: input.id,
      tool,
      target: targetLabel,
      summary,
      highlighted,
      bbox,
      timestamp: Date.now(),
    };
    this.plan.push(entry);

    return {
      status: "executed",
      tier,
      output: {
        dryRun: true,
        executed: false,
        wouldExecute: tool,
        target: targetLabel,
        highlighted,
        summary,
      },
    };
  }
}

export const DRY_RUN_SYSTEM_NOTE =
  "DRY RUN MODE IS ACTIVE. You may inspect and read the page (browser_snapshot, browser_read_page), and you may call browser_click/browser_type/browser_navigate to preview and highlight planned targets — SayDone will NOT perform any click, typing, send, file change, or navigation. After planning and highlighting the target(s), stop calling tools and present the concise plan to the user.";

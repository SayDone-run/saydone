import type { GuardrailSettings, RiskLevel } from "../../shared/types";

export interface ConfirmEvaluation {
  requiresConfirm: boolean;
  hardBlocked: boolean;
  risk: RiskLevel;
  reason: string;
  category: "send" | "delete" | "payment" | "form_submit" | "shell_mutate" | "safe";
}

export interface ActionCandidate {
  tool: string;
  target?: string;
  command?: string;
  payload?: Record<string, unknown>;
}

const HARD_DENY_SHELL_PATTERNS: RegExp[] = [
  /\bsudo\b/i,
  /\brm\s+-rf\s+\/(?:\s|$|\*)/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  /\bshutdown\b|\breboot\b/i,
  /\bformat\s+[a-z]:/i,
];

const MUTATING_SHELL_PATTERNS: RegExp[] = [
  /\b(rm|rmdir|del|erase|mv|move|chmod|chown|kill|pkill|taskkill)\b/i,
  /\b(git\s+push|git\s+reset|npm\s+publish|curl\s+.*-X\s*(POST|PUT|DELETE|PATCH))\b/i,
  /\b(reg\s+delete|diskutil\s+erase)\b/i,
];

const SEND_TOOLS = new Set([
  "telegram_send",
  "whatsapp_send",
  "email_send",
  "slack_send",
  "message_send",
  "post_publish",
]);

const DELETE_TOOLS = new Set([
  "fs_delete",
  "fs_trash",
  "file_remove",
  "email_delete",
]);

const PAYMENT_OR_SUBMIT_TOOLS = new Set([
  "browser_submit_form",
  "payment_checkout",
  "purchase_confirm",
  "transfer_funds",
]);

export const DEFAULT_GUARDRAILS: GuardrailSettings = {
  alwaysConfirmSend: true,
  alwaysConfirmDelete: true,
  alwaysConfirmPay: true,
  alwaysConfirmShell: true,
  maskPasswordFields: true,
};

/**
 * Tier 4 — Deterministic Confirm Policy Guard.
 * Forces human approval on the Confirm card before any external send,
 * destructive filesystem mutation, payment/form submission, or mutating shell command.
 */
export function evaluateActionRisk(
  action: ActionCandidate,
  guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): ConfirmEvaluation {
  const tool = action.tool.trim().toLowerCase();
  const cmd = (action.command ?? String(action.payload?.command ?? "")).trim();
  const target = (action.target ?? "").toLowerCase();

  // Hard deny dangerous root/system commands regardless of user settings
  if (cmd && HARD_DENY_SHELL_PATTERNS.some((re) => re.test(cmd))) {
    return {
      requiresConfirm: true,
      hardBlocked: true,
      risk: "critical",
      category: "shell_mutate",
      reason: "Blocked destructive system command (sudo / disk wipe / shutdown).",
    };
  }

  // Payments & form submissions
  if (
    PAYMENT_OR_SUBMIT_TOOLS.has(tool) ||
    /\b(pay|checkout|purchase|transfer|submit)\b/i.test(tool) ||
    /\b(checkout|billing|stripe|paypal|wire)\b/i.test(target)
  ) {
    return {
      requiresConfirm: guardrails.alwaysConfirmPay,
      hardBlocked: false,
      risk: "critical",
      category: tool.includes("form") ? "form_submit" : "payment",
      reason: "Payment or form submission requires explicit human confirmation.",
    };
  }

  // External message sends & posts
  if (SEND_TOOLS.has(tool) || /_(send|post|publish|reply)$/.test(tool)) {
    return {
      requiresConfirm: guardrails.alwaysConfirmSend,
      hardBlocked: false,
      risk: "high",
      category: "send",
      reason: "Sending an external message or public post requires Confirm approval.",
    };
  }

  // File or record deletions
  if (DELETE_TOOLS.has(tool) || /_(delete|remove|purge|trash)$/.test(tool)) {
    return {
      requiresConfirm: guardrails.alwaysConfirmDelete,
      hardBlocked: false,
      risk: "high",
      category: "delete",
      reason: "Deleting files or records requires Confirm approval.",
    };
  }

  // Mutating shell commands
  if (
    tool === "shell_exec" ||
    tool === "terminal_run" ||
    (cmd.length > 0 && MUTATING_SHELL_PATTERNS.some((re) => re.test(cmd)))
  ) {
    const isMutating = MUTATING_SHELL_PATTERNS.some((re) => re.test(cmd));
    if (isMutating || guardrails.alwaysConfirmShell) {
      return {
        requiresConfirm: true,
        hardBlocked: false,
        risk: isMutating ? "high" : "medium",
        category: "shell_mutate",
        reason: isMutating
          ? "Shell command modifies files, processes, or remote state."
          : "Shell execution guarded by Confirm policy.",
      };
    }
  }

  return {
    requiresConfirm: false,
    hardBlocked: false,
    risk: "low",
    category: "safe",
    reason: "Read-only or reversible native OS action.",
  };
}

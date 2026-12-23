import { foreignRisk } from "./riskWords";
import type { GuardrailSettings, RiskLevel } from "../../shared/types";
import { validateSafeFilePath } from "../files/pathGuard";

export interface ConfirmEvaluation {
  requiresConfirm: boolean;
  hardBlocked: boolean;
  risk: RiskLevel;
  reason: string;
  category: "send" | "delete" | "payment" | "form_submit" | "shell_mutate" | "unknown" | "safe";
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

const PROTECTED_SYSTEM_PATHS = [
  "/",
  "/etc",
  "/usr",
  "/bin",
  "/sbin",
  "/lib",
  "/boot",
  "/var",
  "/System",
  "/Library",
  "/Applications",
  "c:\\windows",
  "c:\\program files",
  "c:\\program files (x86)",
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
 * Validates a filesystem path against path traversal ("..") and protected
 * OS root/system directories.
 */
export function validateSafeFsPath(
  rawPath: string,
  options?: { allowHomeRoot?: boolean },
): { ok: boolean; resolved: string; reason?: string } {
  const res = validateSafeFilePath(rawPath, options);
  return { ok: res.ok, resolved: res.resolved, ...(res.reason ? { reason: res.reason } : {}) };
}

/**
 * Tier 4 — Deterministic Confirm Policy Guard.
 * Forces human approval on the Confirm card before any external send,
 * destructive filesystem mutation, payment/form submission, or mutating shell command,
 * and hard-blocks dangerous root commands or protected system path mutations.
 */
export function evaluateActionRisk(
  action: ActionCandidate,
  guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): ConfirmEvaluation {
  const tool = action.tool.trim().toLowerCase();
  const cmd = (action.command ?? String(action.payload?.command ?? "")).trim();
  const target = (action.target ?? "").toLowerCase();
  const rawFsPath =
    typeof action.payload?.path === "string" ? action.payload.path : "";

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

  // Hard deny path traversal or protected system directory mutations
  if (
    rawFsPath &&
    (tool.startsWith("fs_") || DELETE_TOOLS.has(tool))
  ) {
    const isReadOnly = tool === "fs_list" || tool === "fs_search" || tool === "fs_search_content" || tool === "fs_read_preview" || tool === "fs_read_document" || tool === "fs_open" || tool === "fs_undo";
    const pathCheck = validateSafeFsPath(rawFsPath, { allowHomeRoot: isReadOnly });
    if (!pathCheck.ok) {
      return {
        requiresConfirm: true,
        hardBlocked: true,
        risk: "critical",
        category: "delete",
        reason: pathCheck.reason ?? "Blocked unsafe filesystem path.",
      };
    }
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

export interface BrowserTargetMeta {
  tag?: string;
  type?: string;
  label?: string;
  selector?: string;
  isPassword?: boolean;
}

const SENSITIVE_SUBMIT_EN =
  /(?:^|[^a-z])(submit|send|delete|remove|trash|purge|buy|purchase|pay|checkout|place\s+order|confirm|order\s+now|publish|post\s+comment|transfer|wire)(?:$|[^a-z])/i;
const SENSITIVE_SUBMIT_CYRILLIC =
  /(?<!\p{L})(отправить|удалить|удаление|стереть|купить|заказать|оплатить|оплата|оформить|подтвердить|подтверждаю|опубликовать|разместить|перевести|выслать|послать|приобрести|подписать|очистить|надіслати|відправити|відправлення|вислати|стерти|вилучити|очистити|придбати|перерахувати|підписати|підтверджую|розмістити|поширити|поділитися|видалити|купити|замовити|сплатити|оплатити|оформити|підтвердити|опублікувати|переказати)(?!\p{L})/iu;

/**
 * Evaluates a resolved browser DOM target before click/submit so submit, send,
 * delete, and purchase actions on web pages always pause at the Confirm Guard.
 */
export function evaluateBrowserTargetRisk(
  meta: BrowserTargetMeta,
  guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): ConfirmEvaluation | null {
  if (meta.isPassword) {
    return {
      requiresConfirm: true,
      hardBlocked: true,
      risk: "critical",
      category: "payment",
      reason: "Blocked (fail-closed): cannot interact with password, card, PIN, or OTP fields.",
    };
  }

  const label = (meta.label ?? "").trim();
  const selector = (meta.selector ?? "").trim();
  const type = (meta.type ?? "").toLowerCase().trim();
  const tag = (meta.tag ?? "").toLowerCase().trim();
  const combined = `${label} ${selector}`;

  if (type === "submit") {
    return {
      requiresConfirm: guardrails.alwaysConfirmPay || guardrails.alwaysConfirmSend,
      hardBlocked: false,
      risk: "high",
      category: "form_submit",
      reason: `Submitting form ("${label || selector}") requires explicit human confirmation.`,
    };
  }

  const isClickable = !tag || tag === "button" || tag === "a" || tag === "input" || tag === "div" || tag === "span";
  const foreign = isClickable ? foreignRisk(label) : null;
  if (isClickable && (foreign || SENSITIVE_SUBMIT_EN.test(combined) || SENSITIVE_SUBMIT_CYRILLIC.test(combined))) {
    const isDelete = foreign === "delete" || /(?:delete|remove|trash|purge|удал|стереть|очистить|видалити|стерти|вилучити|очистити)/iu.test(combined);
    const isPay = foreign === "payment" || /(?:buy|purchase|pay|checkout|order|transfer|wire|купить|заказать|оплат|оформить|перевести|приобрести|купити|придбати|замовити|сплатити|оформити|переказати|перерахувати)/iu.test(combined);
    const requires = isDelete
      ? guardrails.alwaysConfirmDelete
      : isPay
        ? guardrails.alwaysConfirmPay
        : guardrails.alwaysConfirmSend;
    return {
      requiresConfirm: requires,
      hardBlocked: false,
      risk: isPay ? "critical" : "high",
      category: isDelete ? "delete" : isPay ? "payment" : "send",
      reason: `Action "${label || selector}" requires explicit human confirmation before executing.`,
    };
  }

  return null;
}

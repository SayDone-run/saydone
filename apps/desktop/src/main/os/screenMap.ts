import type { NativeElementTreeResult, NativeUiElement } from "./nativeUiAdapter";
import { findMatchingNativeElements } from "./nativeUiAdapter";

/** What really happened after an action, judged by comparing the window before and after it. */
export interface ActionOutcome {
  result:
    /** The target itself shows it: the text is in the field, the tick is set. */
    | "confirmed"
    /** The window answered: something opened, appeared, went away or switched. */
    | "changed"
    | "no_change"
    | "error_on_screen"
    /** The program gives too little information to tell. */
    | "unclear";
  note: string;
}

export function isDone(outcome: ActionOutcome): boolean {
  return outcome.result === "confirmed" || outcome.result === "changed";
}

const ACTIONABLE = new Set([
  "button", "link", "menu_item", "checkbox", "radio", "tab", "list_item", "combobox", "text", "toggle", "switch", "slider", "tree_item",
]);
const SWITCH_ROLES = new Set(["checkbox", "radio", "tab", "switch", "toggle"]);
const SWITCH_STATES = ["checked", "selected", "pressed", "expanded", "indeterminate"];

/** Any of these words in a text that has just appeared means trouble. */
const ERROR_WORDS =
  /(?<!\p{L})(?:errors?|failed|failure|could not|couldn[’']t|cannot|can[’']t|unable to|invalid|denied|not found|ошибк\p{L}*|не удалось|не создан\p{L}*|не найден\p{L}*|невозможно|недопустим\p{L}*|отказано|помилк\p{L}*|не вдалося|fehler\p{L}*|fehlgeschlagen|konnte nicht|ungültig\p{L}*|nicht gefunden|erreur|échec|échoué|impossible|introuvable|no se pudo|fall[óo]|inválid\p{L}*|errore|non riuscit\p{L}*|impossibile|erros?|falhou|não foi possível|błąd|nie udało się|nieprawidłow\p{L}*|hata|başarısız|geçersiz)(?!\p{L})/iu;
const NO_ERRORS = /(?<!\p{L})(?:no|0|without|без|нет|keine|ohne|aucune|sin|senza|sem|brak)\s+(?:errors?|ошиб\p{L}*|fehler|erreurs?|errores|errori|erros|błęd\p{L}*)/iu;

export function looksLikeError(text: string): boolean {
  return ERROR_WORDS.test(text) && !NO_ERRORS.test(text);
}

export function isDisabled(el: NativeUiElement): boolean {
  if (el.states.includes("disabled")) return true;
  // AT-SPI has no "disabled": a control that can be used is both enabled and sensitive.
  return el.source === "at-spi" && el.states.includes("showing") && !el.states.includes("sensitive") && !el.states.includes("enabled");
}

/** Known to be there, but scrolled out of view or on a hidden page. */
export function isOutOfView(el: NativeUiElement): boolean {
  return el.source === "at-spi" && el.states.includes("visible") && !el.states.includes("showing");
}

const middle = (el: NativeUiElement) => ({
  x: el.bounds.x + el.bounds.width / 2,
  y: el.bounds.y + el.bounds.height / 2,
});

const holds = (outer: NativeUiElement, inner: NativeUiElement) => {
  const p = middle(inner);
  return p.x >= outer.bounds.x && p.x <= outer.bounds.x + outer.bounds.width && p.y >= outer.bounds.y && p.y <= outer.bounds.y + outer.bounds.height;
};

export type Pick =
  | { kind: "none" }
  | { kind: "one"; element: NativeUiElement }
  /** Several controls fit equally well: the person has to say which one. */
  | { kind: "several"; elements: NativeUiElement[] };

export function pickElement(
  elements: NativeUiElement[],
  query: { name?: string; role?: string; elementId?: string },
): Pick {
  if (query.elementId) {
    const byId = elements.find((el) => el.id === query.elementId);
    const name = query.name?.trim().toLowerCase();
    // Numbers move when the window changes, so a name given with the number has to fit too.
    if (byId && (!name || `${byId.name} ${byId.description ?? ""}`.toLowerCase().includes(name))) {
      return { kind: "one", element: byId };
    }
    if (!name) return { kind: "none" };
  }
  const found = findMatchingNativeElements(elements, { name: query.name, role: query.role });
  if (!found.length) return { kind: "none" };
  const name = query.name?.trim().toLowerCase() ?? "";
  if (!name) return { kind: "one", element: found[0] };

  const rank = (el: NativeUiElement) => {
    const own = el.name.toLowerCase();
    return own === name ? 3 : own.startsWith(name) ? 2 : own.includes(name) ? 1 : 0;
  };
  const best = found.filter((el) => rank(el) === rank(found[0]));
  const usable = best.filter((el) => ACTIONABLE.has(el.role.toLowerCase()));
  const fitting = usable.length ? usable : best;
  // A button and the label inside it are one control, not two.
  const separate = fitting.filter(
    (el, i) => !fitting.some((other, j) => j < i && (holds(other, el) || holds(el, other))),
  );
  return separate.length > 1 ? { kind: "several", elements: separate } : { kind: "one", element: separate[0] };
}

export function describeSeveral(name: string, elements: NativeUiElement[]): string {
  const list = elements
    .slice(0, 6)
    .map((el) => `${el.id} "${el.name}" (${el.role}${el.within ? ` in "${el.within}"` : `, ${Math.round(middle(el).x)}×${Math.round(middle(el).y)}`})`)
    .join("; ");
  return `${elements.length} controls match "${name}": ${list}. Nothing was clicked. Ask the user which one, unless their request already says it, then use its elementId.`;
}

const sameControl = (a: NativeUiElement, b: NativeUiElement) =>
  a.role === b.role && a.name === b.name && Math.abs(middle(a).x - middle(b).x) < 6 && Math.abs(middle(a).y - middle(b).y) < 6;

/** The control in a newer reading of the window: at the same place, or the only one with its name. */
export function findAgain(target: NativeUiElement, elements: NativeUiElement[]): NativeUiElement | undefined {
  const same = elements.find((el) => sameControl(target, el));
  if (same) return same;
  const named = elements.filter((el) => el.role === target.role && el.name === target.name);
  return named.length === 1 ? named[0] : undefined;
}

const CLOCK = /^\D{0,3}\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?\D{0,3}$/i;
const switches = (el: NativeUiElement) => SWITCH_STATES.filter((s) => el.states.includes(s)).join();
const keyOf = (el: NativeUiElement) => `${el.role}|${el.name}|${el.isSensitive ? "" : (el.value ?? "")}|${switches(el)}|${isDisabled(el)}`;

export interface MapChange {
  windowChanged: boolean;
  appeared: NativeUiElement[];
  gone: NativeUiElement[];
}

export function compareMaps(before: NativeElementTreeResult, after: NativeElementTreeResult): MapChange {
  const count = (elements: NativeUiElement[]) => {
    const map = new Map<string, number>();
    for (const el of elements) map.set(keyOf(el), (map.get(keyOf(el)) ?? 0) + 1);
    return map;
  };
  const extra = (elements: NativeUiElement[], other: Map<string, number>) => {
    const left = new Map(other);
    return elements.filter((el) => {
      const n = left.get(keyOf(el)) ?? 0;
      if (n > 0) left.set(keyOf(el), n - 1);
      return n === 0 && !CLOCK.test(el.name || el.value || "");
    });
  };
  return {
    windowChanged: before.window.id !== after.window.id || before.window.title !== after.window.title,
    appeared: extra(after.elements, count(before.elements)),
    gone: extra(before.elements, count(after.elements)),
  };
}

export const hasChange = (c: MapChange) => c.windowChanged || c.appeared.length > 0 || c.gone.length > 0;

const quote = (el: NativeUiElement) => `"${(el.name || (el.isSensitive ? "" : el.value) || el.role).replace(/\s+/g, " ").slice(0, 80)}"`;

export interface JudgeInput {
  kind: "click" | "type" | "other";
  target?: NativeUiElement;
  before: NativeElementTreeResult;
  after: NativeElementTreeResult;
  /** Whether the picture of the window differs; undefined when it is not known. */
  pictureChanged?: boolean;
  typed?: string;
  replaced?: boolean;
}

const plain = (text: string) => text.replace(/[\s\u200b\ufffc]+/g, " ").trim();

export function judge(input: JudgeInput): ActionOutcome {
  const { before, after, target } = input;
  const change = compareMaps(before, after);
  const error = change.appeared.find((el) => looksLikeError(`${el.name} ${el.isSensitive ? "" : (el.value ?? "")}`));
  if (error) return { result: "error_on_screen", note: `The window now shows ${quote(error)}.` };

  if (input.kind === "type" && input.typed !== undefined) {
    const field = target && findAgain(target, after.elements);
    if (field && typeof field.value === "string" && !field.isSensitive) {
      const now = plain(field.value);
      const want = plain(input.typed);
      const fits = input.replaced ? now === want : now.includes(want);
      if (fits) return { result: "confirmed", note: "The field holds the whole text." };
      // The text itself stays out of the note: it may be private.
      return { result: "no_change", note: `The field does not hold the text as it was typed: it has ${now.length} characters, the text has ${want.length}. The program may limit or refuse some characters.` };
    }
  }

  if (input.kind === "click" && target && SWITCH_ROLES.has(target.role)) {
    const now = findAgain(target, after.elements);
    if (now && (switches(now) !== switches(target) || (now.value ?? "") !== (target.value ?? ""))) {
      return { result: "confirmed", note: `${quote(now)} is ${switches(now) || "off"} now.` };
    }
    if (now && !change.windowChanged && target.source === "at-spi") {
      const already = target.role !== "checkbox" && switches(target);
      return already
        ? { result: "confirmed", note: `${quote(now)} was already ${switches(now)}.` }
        : { result: "no_change", note: `${quote(now)} did not switch.` };
    }
  }

  if (change.windowChanged) {
    return { result: "changed", note: `The active window is now "${after.window.title || after.window.appName}".` };
  }
  if (change.appeared.length) return { result: "changed", note: `Appeared: ${change.appeared.slice(0, 4).map(quote).join(", ")}.` };
  if (change.gone.length) return { result: "changed", note: `No longer there: ${change.gone.slice(0, 4).map(quote).join(", ")}.` };

  const target2 = target && findAgain(target, after.elements);
  if (input.kind === "click" && target?.role === "text" && target2?.states.includes("focused")) {
    return { result: "confirmed", note: "The field is ready for typing." };
  }
  // A few elements without a name say nothing about what the window shows.
  const informative = after.elements.length >= 3;
  if (input.pictureChanged || !informative) {
    return { result: "unclear", note: input.pictureChanged === false ? "Nothing visible changed, and the program does not say more." : "The picture changed a little, but nothing shows that it worked. Look at the screen before saying that it is done." };
  }
  return { result: "no_change", note: "Nothing in the window changed." };
}

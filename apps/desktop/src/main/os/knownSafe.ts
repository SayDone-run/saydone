import { evaluateBrowserTargetRisk, DEFAULT_GUARDRAILS, type BrowserTargetMeta, type ConfirmEvaluation } from "./confirmGuard";
import type { GuardrailSettings } from "../../shared/types";

/**
 * No word list covers every language, so clicks work the other way round: a button is pressed
 * without asking only when SayDone positively knows it is harmless. Everything else asks first.
 */
export interface ClickTargetMeta extends BrowserTargetMeta {
  /** False when the element was not on the page. */
  found?: boolean;
  role?: string;
  /** Resolved address of a plain link; empty for links that run a script. */
  href?: string;
  /** Pressing it submits a form, even without type="submit". */
  submits?: boolean;
  /** Every other name the element has: tooltip, visible text, description. */
  texts?: string[];
}

const list = (s: string) => s.trim().split(/\s+/);

const SEARCH_WORDS = list(`search find lookup google поиск искать найти пошук шукати знайти suche suchen finden recherche rechercher
  chercher buscar busca buscador pesquisar pesquisa procurar cerca cercare ricerca szukaj wyszukaj zoeken zoek ara arama meklēt
  検索 搜索 查找 搜尋 검색 بحث חיפוש hledat hľadať sök søg søk haku keresés căutare αναζήτηση търсене`);

/** Closing or cancelling is harmless alone, but not in "Cancel order" or "Close account". */
const ALONE_ONLY = new Set(list(`close cancel dismiss account закрыть отмена отменить закрити скасувати schließen abbrechen fermer annuler
  cerrar cancelar fechar chiudi annulla zamknij anuluj sluiten annuleren kapat iptal aizvērt atcelt 閉じる キャンセル 关闭 取消 關閉`));

const SAFE_WORDS = new Set([
  ...SEARCH_WORDS,
  ...list(`
  next previous prev back forward up down left right home menu more less show hide view open expand collapse details help about
  settings preferences options tools filter filters sort zoom refresh reload undo redo copy cut paste select all none edit new tab tabs
  window file files folder folders page pages list grid note notes draft drafts save as download downloads print preview play pause mute
  unmute volume fullscreen full screen first last top bottom today day week month year calendar inbox history bookmarks language theme
  dark light mode sign log in login read release results result images videos news maps button icon link the a of and to my add cart
  basket bag wishlist favorites favourites compose document spreadsheet table text bold italic underline format insert minimize maximize
  далее вперед вперёд назад вверх вниз влево вправо главная меню ещё еще больше меньше показать скрыть открыть развернуть свернуть подробнее
  помощь справка настройки параметры инструменты фильтр фильтры сортировка обновить копировать вырезать вставить выбрать все всё изменить
  создать новый новая новое вкладка окно файл файлы папка папки страница список заметка заметки черновик черновики сохранить скачать загрузки
  печать просмотр воспроизвести пауза громкость сегодня день неделя месяц год календарь входящие история закладки язык тема войти вход
  кнопка в корзину добавить избранное документ таблица текст
  далі вперед назад головна показати приховати відкрити детальніше допомога налаштування фільтр оновити копіювати вставити вибрати редагувати
  створити новий нова нове вкладка вікно сторінка нотатка чернетка зберегти завантажити друк сьогодні увійти додати кошик
  weiter zurück vor mehr weniger anzeigen ausblenden öffnen hilfe einstellungen aktualisieren kopieren einfügen bearbeiten neu speichern
  herunterladen drucken heute anmelden startseite menü
  suivant précédent retour accueil plus moins afficher masquer ouvrir aide paramètres actualiser copier coller modifier nouveau enregistrer
  télécharger imprimer connexion
  siguiente anterior atrás inicio más menos mostrar ocultar abrir ayuda ajustes configuración actualizar copiar pegar editar nuevo guardar
  descargar imprimir menú próximo voltar mais ajuda configurações atualizar colar novo salvar baixar
  avanti indietro successivo precedente mostra nascondi apri aiuto impostazioni aggiorna copia incolla modifica nuovo salva scarica stampa
  dalej wstecz następna następny poprzednia poprzedni więcej mniej pokaż ukryj otwórz pomoc ustawienia odśwież kopiuj wklej edytuj nowy
  zapisz pobierz drukuj
  volgende vorige terug meer minder tonen verbergen openen instellingen vernieuwen bewerken nieuw opslaan downloaden
  sonraki önceki geri ileri göster gizle aç yardım ayarlar yenile kopyala yapıştır düzenle yeni kaydet indir
  nākamais iepriekšējais atpakaļ rādīt slēpt atvērt palīdzība iestatījumi atjaunot kopēt ielīmēt rediģēt jauns saglabāt lejupielādēt
  次へ 前へ 戻る メニュー 表示 開く 設定 ヘルプ 保存 更新 ホーム コピー 編集 新規
  下一页 上一页 下一步 上一步 返回 菜单 更多 打开 设置 帮助 保存 刷新 首页 复制 编辑 新建 下载`),
]);

/** Controls that only take text, choose or switch a view. */
const PASSIVE_ROLES = /^(?:text|textbox|searchbox|combobox|checkbox|radio|radio_button|switch|tab|list_item|listitem|option|tree_item|treeitem|label|heading|slider)$/;
const PASSIVE_TAGS = /^(?:textarea|select|option|summary|label)$/;
const BUTTON_INPUTS = /^(?:button|submit|image|reset)$/;

const clean = (s: string) => s.normalize("NFC").toLowerCase().replace(/[…:!"'“”«»‹›<>|/&·•()[\]]/g, " ").trim();

export function isKnownSafeLabel(label: string): boolean {
  if (/^[\s\d+=.,%()÷‹›«»<>-]+$/.test(label)) return label.trim() !== "";
  const tokens = clean(label).split(/\s+/).filter(Boolean);
  if (tokens.length === 1 && ALONE_ONLY.has(tokens[0])) return true;
  return tokens.length > 0 && tokens.every((t) => SAFE_WORDS.has(t) || /^\d+$/.test(t));
}

const SEARCH_RE = new RegExp(
  `(?<!\\p{L})(?:${SEARCH_WORDS.filter((w) => /^\p{Script=Latin}|^\p{Script=Cyrillic}|^\p{Script=Greek}/u.test(w)).join("|")})(?!\\p{L})|検索|搜索|搜尋|查找|검색|بحث|חיפוש`,
  "iu",
);
export const SEARCH_PATTERN = SEARCH_RE.source;

export function isSearchLabel(label: string): boolean {
  return SEARCH_RE.test(label.normalize("NFC"));
}

const URL_VERBS = /^(?:delete|remove|destroy|purge|unsubscribe|purchase|pay|send|submit|transfer|confirm|logout|signout|drop|cancel)$/;

/** An address that does something when opened, such as /posts/5/delete or ?action=remove. */
export function isActionUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(url.protocol)) return false;
  const parts = url.pathname.toLowerCase().split("/").filter(Boolean).map((p) => p.replace(/\.\w+$/, "").split(/[-_]/));
  if (parts.some((p) => p.length <= 2 && URL_VERBS.test(p[0]))) return true;
  for (const [key, value] of url.searchParams) {
    if (URL_VERBS.test(key.toLowerCase())) return true;
    if (/^(?:action|do|cmd|op|act|task|method|_method)$/i.test(key)) return true;
    if (/(?:csrf|nonce|authenticity)/i.test(key)) return true;
  }
  return false;
}

function isPlainLink(meta: ClickTargetMeta): boolean {
  if (meta.tag !== "a" || !meta.href || meta.role === "button" || isActionUrl(meta.href)) return false;
  // "/posts/5/kustuta": one word after a record number is usually an action on that record.
  return /^https?:/i.test(meta.href) && !/\/\d+\/[^/?#\d]+\/?(?:[?#]|$)/.test(meta.href);
}

const NO_TEXT_INPUTS = /^(?:button|submit|image|reset|checkbox|radio|file|range|color|hidden)$/;
const TEXT_ROLES = /^(?:textbox|searchbox|combobox|spinbutton)$/;

/** Something to write in. Typing starts with a click, so anything else would be pressed, not written in. */
export function isTextField(meta: { tag?: string; type?: string; role?: string; editable?: boolean }): boolean {
  const tag = (meta.tag ?? "").toLowerCase();
  if (tag === "textarea" || meta.editable) return true;
  if (tag === "input") return !NO_TEXT_INPUTS.test((meta.type ?? "").toLowerCase());
  return TEXT_ROLES.test((meta.role ?? "").toLowerCase());
}

/** Decides whether a click may go ahead. Null means it is known to be harmless. */
export function evaluateClickRisk(
  meta: ClickTargetMeta,
  guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): ConfirmEvaluation | null {
  const names = [meta.label ?? "", ...(meta.texts ?? [])].map((t) => t.trim()).filter(Boolean);
  const known = evaluateBrowserTargetRisk(meta, guardrails);
  if (known) return known;
  for (const label of names.slice(1)) {
    const risky = evaluateBrowserTargetRisk({ ...meta, label }, guardrails);
    if (risky) return risky;
  }

  const tag = (meta.tag ?? "").toLowerCase();
  const role = (meta.role ?? "").toLowerCase();
  const type = (meta.type ?? "").toLowerCase();
  const safeName = names.length > 0 && names.every(isKnownSafeLabel);
  if (meta.submits) {
    if (names.length > 0 && names.every((n) => isKnownSafeLabel(n) && isSearchLabel(n))) return null;
  } else if (
    safeName ||
    PASSIVE_TAGS.test(tag) ||
    (tag === "input" && !BUTTON_INPUTS.test(type)) ||
    (tag !== "button" && tag !== "input" && PASSIVE_ROLES.test(role)) ||
    isPlainLink({ ...meta, tag, role })
  ) {
    return null;
  }

  const name = meta.label?.trim() || meta.selector || "this button";
  return {
    requiresConfirm: guardrails.alwaysConfirmSend || guardrails.alwaysConfirmDelete || guardrails.alwaysConfirmPay,
    hardBlocked: false,
    risk: "high",
    category: meta.submits ? "form_submit" : "unknown",
    reason: meta.submits
      ? `Submitting form ("${name}") requires explicit human confirmation.`
      : `SayDone is not sure what "${name}" does, so it asks before pressing it.`,
  };
}

/** Enter sends messages and submits forms, so only search and address fields may use it freely. */
export function evaluateEnterRisk(
  field: string | undefined,
  guardrails: GuardrailSettings = DEFAULT_GUARDRAILS,
): ConfirmEvaluation | null {
  const label = field?.trim() ?? "";
  if (label && isSearchLabel(label) && !evaluateBrowserTargetRisk({ label }, guardrails)) return null;
  return evaluateClickRisk({ label: label || "Enter", type: "submit" }, guardrails);
}

/**
 * Text that is really key presses. A line break is Enter, Tab walks from control to control, and a
 * space with nothing else presses the button the cursor is on. Such "text" gets the question a key press gets.
 */
export function textPressesKeys(text: string): boolean {
  return /[\r\n\t]/.test(text) || (text.length > 0 && text.trim() === "");
}

const FREE_HOTKEY =
  /^(?:(?:shift\+)?(?:tab|left|right|up|down|home|end|page_?up|page_?down|arrow(?:left|right|up|down))|esc(?:ape)?|f[356]|f11|(?:ctrl|cmd|command|super|meta)\+(?:(?:shift\+)?(?:left|right|up|down|home|end|tab|z|t)|[acfglnoprsvy+=0-]))$/i;

/** Enter, Space, Delete and unknown shortcuts can press, send or delete in any program. */
export function hotkeyNeedsConfirm(keys: string): boolean {
  return !FREE_HOTKEY.test(keys.replace(/\s+/g, ""));
}

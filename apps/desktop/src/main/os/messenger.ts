import type { NativeUiAdapter, NativeUiElement, NativeWindowInfo } from "./nativeUiAdapter";

/** What the messenger work needs from the engine: hands, eyes that never touch a protected window, and the clipboard. */
export interface MessengerHands {
  adapter: NativeUiAdapter;
  focusApp(app: string): Promise<void>;
  /** The window in front, already checked to be safe to use. */
  front(): Promise<NativeWindowInfo>;
  /** Finds a thing by sight when the program tells nothing about itself. */
  locate(what: string): Promise<{ x: number; y: number } | null>;
  /** Answers a short question about what is on the screen; null without an AI that sees. */
  read(question: string): Promise<string | null>;
  copyFiles(paths: string[]): Promise<void>;
  copyText(text: string): Promise<void>;
  pasteKeys: string;
  wait(ms: number): Promise<void>;
}

export type ChatSearch =
  | { state: "open"; chat: string; how: "names" | "sight" }
  | { state: "choose"; found: string[] }
  | { state: "none"; found: string[] };

const SEARCH = /search|find|поиск|найти|искать|пошук|знайти|suche|recherch|buscar|busca|cerca|szukaj|zoeken|ara\b|meklēt|検索|搜索/iu;
const COMPOSER = /message|write|reply|caption|сообщени|написать|подпись|повідомлен|підпис|nachricht|écri|mensaje|mensagem|messaggio|wiadomo|bericht|mesaj|ziņ|メッセージ|消息/iu;
/** Below such a heading the list shows old messages and strangers, not the person's own chats. */
const OTHER_RESULTS = /^(?:messages|global search.*|global results|public posts|сообщения|глобальный поиск.*|публичные посты|повідомлення|глобальний пошук.*|nachrichten|globale suche.*)$/iu;
const SEND_BUTTON = /^(?:send(?: message)?|отправить(?: сообщение)?|надіслати|відправити|senden|envoyer|enviar|invia|wyślij|verzenden|gönder|nosūtīt)$/iu;
const ENTRY = /entry|edit|text ?(?:box|field|area)|textbox|searchbox|search ?box|combo/i;

/** Names are compared without case, emoji and punctuation: "Мама ❤️" and "мама" are the same name. */
export function plainName(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}@+]+/gu, " ").trim();
}

const isEntry = (el: NativeUiElement) => ENTRY.test(`${el.role} ${el.rawRole ?? ""}`) && !el.isPassword && !el.isSensitive;
const bottom = (el: NativeUiElement) => el.bounds.y + el.bounds.height;
const words = (el: NativeUiElement) => `${el.name} ${el.description ?? ""}`;

function searchField(els: NativeUiElement[]): NativeUiElement | undefined {
  return els.filter((el) => isEntry(el) && SEARCH.test(words(el))).sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)[0];
}

function composerField(els: NativeUiElement[]): NativeUiElement | undefined {
  const search = searchField(els);
  const fields = els.filter((el) => isEntry(el) && el !== search && !SEARCH.test(words(el)) && el.bounds.width > 0);
  const named = fields.filter((el) => COMPOSER.test(words(el)));
  return (named.length ? named : fields).sort((a, b) => bottom(b) - bottom(a))[0];
}

/** The first line of a list row is the name; the rest is the last message and the time. */
const titleOf = (el: NativeUiElement) => el.name.split(/[\n,|•·]/)[0].trim();

/** True when the name stands at the top of the conversation that the message field belongs to. */
function headerShows(els: NativeUiElement[], chat: string, window: NativeWindowInfo): boolean {
  const composer = composerField(els);
  if (!composer) return false;
  const wanted = plainName(chat);
  const top = window.bounds.y + window.bounds.height * 0.25;
  return els.some(
    (el) =>
      !isEntry(el) &&
      el.bounds.height > 0 &&
      el.bounds.y < top &&
      el.bounds.y < composer.bounds.y &&
      el.bounds.x + el.bounds.width / 2 >= composer.bounds.x - 90 &&
      plainName(titleOf(el)) === wanted,
  );
}

async function headerIs(hands: MessengerHands, chat: string): Promise<"names" | "sight" | null> {
  const window = await hands.front();
  const { elements } = await hands.adapter.getElementTree({ windowId: window.id, maxNodes: 1500 });
  if (headerShows(elements, chat, window)) return "names";
  // The program does name its parts, so what they say counts, not a guess from a picture.
  if (composerField(elements)) return null;
  const seen = await hands.read(
    "Which person or group is the conversation that is open now? Answer with only the exact name written at the top of it, or NONE.",
  );
  return seen && plainName(seen.replace(/^["«“]|["»”.]$/g, "")) === plainName(chat) ? "sight" : null;
}

function rowsNamed(els: NativeUiElement[], search: NativeUiElement, chat: string): { exact: NativeUiElement[]; similar: string[] } {
  const wanted = plainName(chat);
  const right = search.bounds.x + search.bounds.width + 120;
  const column = els
    .filter((el) => !isEntry(el) && el.name.trim() && el.bounds.height > 0 && el.bounds.y >= bottom(search) - 4 && el.bounds.x + Math.min(el.bounds.width, 200) / 2 <= right)
    .sort((a, b) => a.bounds.y - b.bounds.y);
  const end = column.find((el) => OTHER_RESULTS.test(el.name.trim()))?.bounds.y ?? Infinity;
  const exact: NativeUiElement[] = [];
  const similar = new Set<string>();
  for (const el of column) {
    if (el.bounds.y >= end) break;
    const title = plainName(titleOf(el));
    if (title === wanted) {
      // A row, its text and its picture are one chat.
      const last = exact.at(-1);
      if (!last || el.bounds.y >= bottom(last) - 4) exact.push(el);
    } else if (title && title.length < 60 && title.split(" ").some((w) => wanted.split(" ").some((q) => q.length > 2 && w.startsWith(q.slice(0, Math.max(3, q.length - 1)))))) {
      similar.add(titleOf(el));
    }
  }
  return { exact, similar: [...similar].slice(0, 6) };
}

/** Opens the chat with exactly this name. Never settles for a similar one: that is for the person to choose. */
export async function openChat(hands: MessengerHands, app: string, chat: string): Promise<ChatSearch> {
  await hands.focusApp(app);
  let window: NativeWindowInfo | null = null;
  for (let i = 0; i < 20; i++) {
    const now = await hands.front().catch((err: Error) => (/own window|cannot verify/.test(err.message) ? null : Promise.reject(err)));
    if (now && `${now.title} ${now.appName} ${now.wmClass ?? ""}`.toLowerCase().includes(app.toLowerCase())) {
      window = now;
      break;
    }
    await hands.wait(250);
  }
  if (!window) throw new Error(`${app} did not come to the front. Is it installed and signed in? Nothing was sent.`);

  const already = await headerIs(hands, chat);
  if (already) return { state: "open", chat, how: already };

  const tree = async () => (await hands.adapter.getElementTree({ windowId: window.id, maxNodes: 1500 })).elements;
  const search = searchField(await tree());
  if (search) {
    await hands.adapter.typeText(chat, { element: search, clearFirst: true });
    let best: ReturnType<typeof rowsNamed> = { exact: [], similar: [] };
    let steady = 0;
    for (let i = 0; i < 10 && steady < 2; i++) {
      await hands.wait(350);
      const next = rowsNamed(await tree(), search, chat);
      steady = next.exact.length > 0 && next.exact.length === best.exact.length ? steady + 1 : 0;
      best = next;
    }
    if (best.exact.length > 1) return { state: "choose", found: best.exact.map((el) => el.name.replace(/\s+/g, " ").slice(0, 80)) };
    if (!best.exact.length) return { state: "none", found: best.similar };
    await hands.front();
    await hands.adapter.clickElement(best.exact[0]);
  } else {
    const field = await hands.locate("the search field above the list of chats");
    if (!field) throw new Error(`SayDone cannot find the search field in ${app}. Nothing was sent.`);
    await hands.adapter.typeText(chat, { point: field, clearFirst: true });
    await hands.wait(1500);
    const list = await hands.read(
      "Look only at the list of chats and contacts found by the search, not at found messages. Write the exact names, one per line, or NONE.",
    );
    const names = (list ?? "").split("\n").map((n) => n.replace(/^[-*\d.\s]+/, "").trim()).filter((n) => n && !/^none$/i.test(n));
    const same = names.filter((n) => plainName(n) === plainName(chat));
    if (same.length > 1) return { state: "choose", found: same };
    if (!same.length) return { state: "none", found: names.slice(0, 6) };
    const row = await hands.locate(`the chat named "${same[0]}" in the list of found chats`);
    if (!row) return { state: "none", found: names.slice(0, 6) };
    await hands.front();
    await hands.adapter.clickPoint(row.x, row.y);
  }

  for (let i = 0; i < 6; i++) {
    await hands.wait(350);
    const how = await headerIs(hands, chat);
    if (how) return { state: "open", chat, how };
    if (!search) break;
  }
  throw new Error(`SayDone could not make sure that the chat "${chat}" is open. Nothing was sent.`);
}

/** Whether the open conversation already shows this text. */
export async function chatShows(hands: MessengerHands, text: string): Promise<boolean> {
  const window = await hands.front();
  const { elements } = await hands.adapter.getElementTree({ windowId: window.id, maxNodes: 1500 });
  const wanted = plainName(text);
  const composer = composerField(elements);
  return Boolean(wanted && composer) && elements.some((el) => !isEntry(el) && el.bounds.x + el.bounds.width / 2 >= composer!.bounds.x - 90 && plainName(el.name).includes(wanted));
}

/** Puts the text and files into the open chat and sends them. Checks the name once more right before. */
export async function sendToOpenChat(
  hands: MessengerHands,
  app: string,
  chat: string,
  text: string,
  files: string[],
): Promise<{ verified: boolean; outcome: string }> {
  const how = await headerIs(hands, chat);
  if (!how) throw new Error(`The open chat is not "${chat}" any more. Nothing was sent.`);
  const window = await hands.front();
  const elements = async () => (await hands.adapter.getElementTree({ windowId: window.id, maxNodes: 1500 })).elements;
  const before = await elements();
  const composer = composerField(before);
  const draft = plainName(composer?.value ?? "");
  if (composer && draft && draft !== plainName(composer.name)) {
    throw new Error(`There is an unfinished message in the chat with "${chat}". SayDone does not touch it. Nothing was sent.`);
  }
  const spot = composer ? null : await hands.locate("the field for writing a message at the bottom of the conversation");
  if (!composer && !spot) throw new Error(`SayDone cannot find the message field in ${app}. Nothing was sent.`);
  if (composer) await hands.adapter.clickElement(composer);
  else await hands.adapter.clickPoint(spot!.x, spot!.y);

  if (files.length) {
    await hands.copyFiles(files);
    await hands.adapter.pressHotkey(hands.pasteKeys);
    await hands.wait(1500);
  }
  if (text) {
    // Typed line breaks would send the message in pieces.
    if (/[\r\n]/.test(text)) {
      await hands.copyText(text);
      await hands.adapter.pressHotkey(hands.pasteKeys);
    } else {
      await hands.adapter.typeText(text);
    }
    await hands.wait(300);
  }
  const front = await hands.front();
  if (front.pid !== window.pid) throw new Error("Another window came to the front. The message is written but was not sent.");
  const ready = await elements();
  if (composer && !files.length) {
    const written = plainName(composerField(ready)?.value ?? "");
    if (written && !written.includes(plainName(text))) throw new Error("The text in the message field is not what was asked for. Nothing was sent.");
  }
  await hands.adapter.pressHotkey("Return");
  await hands.wait(900);

  let after = await elements();
  const left = () => plainName(composerField(after)?.value ?? "");
  const shows = (els: NativeUiElement[]) => els.filter((el) => !isEntry(el) && text && plainName(el.name).includes(plainName(text))).length;
  if (composer && text && !files.length && left().includes(plainName(text))) {
    // Some people set Enter to start a new line.
    const button = after.filter((el) => SEND_BUTTON.test(el.name.trim())).at(-1);
    if (button) {
      await hands.adapter.clickElement(button);
      await hands.wait(900);
      after = await elements();
    }
  }
  const verified = composer
    ? text
      ? shows(after) > shows(before) && !left().includes(plainName(text))
      : after.length !== before.length && !left()
    : /^\W*yes/i.test((await hands.read("Is the newest message in the open conversation, at the bottom, sent by the user just now? Answer YES or NO.")) ?? "");
  return {
    verified,
    outcome: verified
      ? `Sent to "${chat}" in ${app}.`
      : `The message to "${chat}" was handed over, but SayDone does not see it in the chat. Tell the user to look; do not send it again.`,
  };
}

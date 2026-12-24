import type { NativeUiAdapter, NativeUiElement, NativeWindowInfo } from "./nativeUiAdapter";

const TITLE = /(?<!\p{L})(?:open|save|choose|select|upload|attach|browse|import|export|откры|сохран|выб[ео]р|загруз|прикреп|відкри|збере|вибер|вибір|öffnen|speichern|auswählen|hochladen|ouvrir|enregistrer|choisir|abrir|guardar|seleccion|salvar|selecion|apri|salva|scegli|otwórz|zapisz|wybierz)/iu;
const CANCEL = /^(?:cancel|отмена|скасувати|abbrechen|annuler|cancelar|annulla|anuluj)$/iu;
const GO = /^(?:open|save|choose|select|upload|ok|открыть|сохранить|выбрать|відкрити|зберегти|вибрати|öffnen|speichern|auswählen|ouvrir|enregistrer|choisir|abrir|guardar|elegir|salvar|apri|salva|scegli|otwórz|zapisz|wybierz)$/iu;
const plain = (name: string) => name.replace(/[_&…]/g, "").replace(/\(.\)$/, "").trim();

/** The system window for picking or saving a file has both a button to go on and one to cancel. */
export function looksLikeFileWindow(title: string, elements: Pick<NativeUiElement, "name" | "role">[]): boolean {
  const names = elements.filter((e) => /button/i.test(e.role)).map((e) => plain(e.name));
  // "Delete all? Cancel / OK" has the same two buttons. A file window also has somewhere to write
  // or pick a name, or says in its title what it is for.
  const hasField = elements.some((e) => /text|edit|entry|combo|list|table|tree|outline|browser/i.test(e.role));
  if (names.some((n) => CANCEL.test(n)) && names.some((n) => GO.test(n))) {
    // "Open" or "Save" says what the window is for; a bare "OK" says nothing.
    return names.some((n) => GO.test(n) && !/^ok$/i.test(n)) || hasField || TITLE.test(title);
  }
  // Some systems do not name the buttons. Then the title must be all there is to go by.
  return names.length === 0 && TITLE.test(title);
}

export interface FileDialogHands {
  adapter: NativeUiAdapter;
  platform: NodeJS.Platform;
  front: () => Promise<NativeWindowInfo>;
  wait: (ms: number) => Promise<void>;
}

/** Answers the open "choose a file" or "save as" window by typing the full path, as a person can. */
export async function answerFileWindow(hands: FileDialogHands, paths: string[]): Promise<{ window: string; verified: boolean }> {
  const { adapter, platform } = hands;
  const window = await hands.front();
  const { elements } = await adapter.getElementTree({ windowId: window.id, maxNodes: 600 });
  if (!looksLikeFileWindow(window.title, elements)) {
    throw new Error("No window for choosing a file is in front. Open it first, for example with the button that attaches a file. Nothing was chosen.");
  }
  if (paths.length > 1 && platform !== "win32") throw new Error("This window takes one path at a time. Choose the first file, then open the window again. Nothing was chosen.");

  if (platform === "darwin") {
    await adapter.pressHotkey("Cmd+Shift+G");
    await hands.wait(900);
    await adapter.typeText(paths[0], { pressEnter: true });
    await hands.wait(900);
    await adapter.pressHotkey("Return");
  } else if (platform === "win32") {
    await adapter.pressHotkey("Alt+N");
    await hands.wait(200);
    await adapter.typeText(paths.length > 1 ? paths.map((p) => `"${p}"`).join(" ") : paths[0], { clearFirst: true, pressEnter: true });
  } else {
    // In a "save" window the name field has the cursor already; Ctrl+L brings up the path line in an "open" one.
    if (!elements.some((e) => /text|entry|edit/i.test(e.role) && e.states?.some((s) => /focused/i.test(s)))) {
      await adapter.pressHotkey("Ctrl+L");
      await hands.wait(400);
    }
    await adapter.typeText(paths[0], { clearFirst: true });
    await hands.wait(400);
    await adapter.pressHotkey("Return");
  }

  for (let i = 0; i < 12; i++) {
    await hands.wait(300);
    if (!(await adapter.listWindows()).some((w) => w.id === window.id && w.title === window.title)) return { window: window.title, verified: true };
  }
  // On a Mac the window can be a sheet of the program itself, so the buttons tell.
  const after = await adapter.getActiveWindow().catch(() => null);
  const left = after ? (await adapter.getElementTree({ windowId: after.id, maxNodes: 600 })).elements : [];
  return { window: window.title, verified: Boolean(after) && left.length > 0 && !looksLikeFileWindow(after!.title, left) };
}

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** What these steps need from the connection to the browser. */
export interface PageLink {
  send<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>): Promise<T>;
  evaluate<T>(expression: string): Promise<T>;
  on(event: string, listener: (params: Record<string, unknown>) => void): () => void;
  /** Addresses of all open tabs. */
  tabs(): Promise<string[]>;
  click(target: string | number): Promise<unknown>;
  /** The page function that finds a control by selector or by the words on it. */
  finder: string;
}

export interface SavedFile {
  path: string;
  bytes: number;
  /** Set for programs: they are saved, never started. */
  note?: string;
}

const PROGRAM = /\.(?:exe|msi|msix|bat|cmd|com|scr|ps1|vbs|jse?|wsf|jar|reg|lnk|hta|dmg|pkg|app|command|sh|run|appimage|deb|rpm|apk)$/i;
const TYPES: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", heic: "image/heic", svg: "image/svg+xml", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg",
  txt: "text/plain", csv: "text/csv", html: "text/html", xml: "application/xml", json: "application/json", zip: "application/zip", rtf: "application/rtf",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const extension = (file: string) => path.extname(file).slice(1).toLowerCase();
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Whether a form that lists what it takes (".pdf,image/*") takes this file. */
export function accepts(list: string, file: string): boolean {
  const allowed = list.toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  if (!allowed.length || allowed.includes("*") || allowed.includes("*/*")) return true;
  const ext = extension(file);
  const type = TYPES[ext];
  return allowed.some((a) => a === `.${ext}` || (a.includes("/") && (!type || a === type || (a.endsWith("/*") && type.startsWith(a.slice(0, -1))))));
}

/** A file name a site may suggest, made harmless: no folders, no hidden files, no reversed letters. */
export function plainFileName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, "")
    .replace(/^[. ]+|[. ]+$/g, "");
  const ext = path.extname(base).slice(0, 12);
  return `${base.slice(0, base.length - path.extname(base).length).slice(0, 120) || "file"}${ext}`;
}

function nameFrom(headers: Record<string, string>, url: string): string {
  const said = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-disposition")?.[1] ?? "";
  const wide = /filename\*\s*=\s*[^']*''([^;]+)/i.exec(said)?.[1];
  let name = "";
  try {
    name = wide ? decodeURIComponent(wide.trim()) : (/filename\s*=\s*"?([^";]+)/i.exec(said)?.[1] ?? decodeURIComponent(new URL(url).pathname.split("/").pop() ?? ""));
  } catch {
    /* a broken name is replaced below */
  }
  name = plainFileName(name);
  if (path.extname(name)) return name;
  const type = (Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "").split(";")[0].trim().toLowerCase();
  const ext = Object.keys(TYPES).find((k) => TYPES[k] === type);
  return ext ? `${name}.${ext}` : name;
}

/** Moves a finished download to its place and never replaces a file that is there. */
/**
 * Removes the hidden folder a download waited in. The browser can still be finishing with it
 * (on a Mac it puts its own notes there a moment later), so it is removed again shortly after.
 */
function sweep(temp: string): void {
  const remove = () => {
    try {
      fs.rmSync(temp, { recursive: true, force: true });
    } catch {
      // Still in use: the next try takes it.
    }
  };
  remove();
  for (const later of [1500, 6000, 20_000]) setTimeout(remove, later).unref();
}

/** A waiting folder that outlived its download (the app was closed too early) goes at the next one. */
function sweepOld(folder: string): void {
  try {
    for (const name of fs.readdirSync(folder)) {
      if (!/^\.saydone-[A-Za-z0-9]{6}$/.test(name)) continue;
      const old = path.join(folder, name);
      if (Date.now() - fs.statSync(old).mtimeMs > 10 * 60_000) fs.rmSync(old, { recursive: true, force: true });
    }
  } catch {
    // Not ours to insist on.
  }
}

function keep(from: string, folder: string, name: string): SavedFile {
  const ext = path.extname(name);
  for (let i = 1; i < 500; i++) {
    const file = path.join(folder, i > 1 ? `${name.slice(0, name.length - ext.length)} (${i})${ext}` : name);
    try {
      fs.closeSync(fs.openSync(file, "wx"));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw err;
    }
    fs.renameSync(from, file);
    return { path: file, bytes: fs.statSync(file).size, ...(PROGRAM.test(name) ? { note: "This is a program. It was only saved; do not start it unless the user asks for that." } : {}) };
  }
  throw new Error(`There are too many files called ${name}.`);
}

/** Reads an address with the page's own sign-in. Null when it is a web page or cannot be read this way. */
async function readAddress(link: PageLink, url: string, temp: string, signal?: AbortSignal): Promise<string | null> {
  const tree = await link.send<{ frameTree: { frame: { id: string } } }>("Page.getFrameTree");
  const { resource } = await link.send<{ resource: { success: boolean; httpStatusCode?: number; stream?: string; headers?: Record<string, string> } }>(
    "Network.loadNetworkResource",
    { frameId: tree.frameTree.frame.id, url, options: { disableCache: false, includeCredentials: true } },
  );
  const headers = resource.headers ?? {};
  if (!resource.stream) return null;
  try {
    const type = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
    const attached = Object.entries(headers).some(([k, v]) => k.toLowerCase() === "content-disposition" && /attachment/i.test(v));
    const name = nameFrom(headers, url);
    // A program goes the browser's own way, so that the system still marks it as coming from the internet.
    if (!resource.success || (resource.httpStatusCode ?? 200) >= 400 || (/html/i.test(type) && !attached) || PROGRAM.test(name)) return null;
    const file = fs.openSync(path.join(temp, "part"), "w");
    try {
      for (;;) {
        if (signal?.aborted) throw new Error("Aborted by user stop.");
        const piece = await link.send<{ data: string; base64Encoded?: boolean; eof: boolean }>("IO.read", { handle: resource.stream, size: 1_000_000 });
        if (piece.data) fs.writeSync(file, Buffer.from(piece.data, piece.base64Encoded ? "base64" : "utf8"));
        if (piece.eof) break;
      }
    } finally {
      fs.closeSync(file);
    }
    return name;
  } finally {
    await link.send("IO.close", { handle: resource.stream }).catch(() => undefined);
  }
}

/** Saves the file behind a link, a button, a video or an address. */
export async function downloadFile(
  link: PageLink,
  what: { selector?: string; target?: string | number; url?: string },
  folder: string,
  options: { signal?: AbortSignal; startMs?: number; stallMs?: number } = {},
): Promise<SavedFile> {
  const { signal } = options;
  fs.mkdirSync(folder, { recursive: true });
  // Next to the final place, so that moving it there keeps the system's own marks on the file.
  sweepOld(folder);
  const temp = fs.mkdtempSync(path.join(folder, ".saydone-"));
  let started: { guid: string; name: string; url: string } | null = null;
  const answers = new Map<string, Record<string, string>>();
  let state = "";
  let lastNews = Date.now();
  const offs = [
    link.on("Browser.downloadWillBegin", (p) => {
      started ??= { guid: String(p.guid), name: plainFileName(String(p.suggestedFilename ?? "")), url: String(p.url ?? "") };
      lastNews = Date.now();
    }),
    link.on("Browser.downloadProgress", (p) => {
      if (p.guid !== started?.guid) return;
      state = String(p.state);
      lastNews = Date.now();
    }),
    // The browser sometimes reports a file before it has read the name the site gave it.
    link.on("Network.responseReceived", (p) => {
      const response = p.response as { url?: string; headers?: Record<string, string> } | undefined;
      if (response?.url && answers.size < 200) answers.set(response.url, response.headers ?? {});
    }),
  ];
  try {
    let url = what.url;
    if (!url && what.selector) {
      url = (await link.evaluate<string>(`(() => {
        const found = (${link.finder})(${JSON.stringify(what.selector)});
        if (!found) return '';
        const el = found.el, a = el.closest('a[href]');
        if (a) return a.href;
        const media = /^(VIDEO|AUDIO|IMG)$/.test(el.tagName) ? el : null;
        return media ? media.currentSrc || media.src || '' : '';
      })()`)) || undefined;
    }
    if (url && /^https?:/i.test(url)) {
      const name = await readAddress(link, url, temp, signal).catch((err) => {
        if (signal?.aborted) throw err;
        return null;
      });
      if (name) return keep(path.join(temp, "part"), folder, name);
    }

    await link.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: temp, eventsEnabled: true });
    await link.send("Network.enable").catch(() => undefined);
    const before = await link.tabs();
    if (what.target !== undefined) await link.click(what.target);
    else {
      await link.evaluate(`(() => { const a = document.createElement('a'); a.href = ${JSON.stringify(url)}; a.download = ''; document.body.append(a); a.click(); a.remove(); })()`);
    }
    const clicked = Date.now();
    let looked = clicked + 500;
    const inNewTab = async () => {
      for (const shown of (await link.tabs()).filter((t) => /^https?:/i.test(t) && !before.includes(t))) {
        const name = await readAddress(link, shown, temp, signal).catch(() => null);
        if (name) return keep(path.join(temp, "part"), folder, name);
      }
      return null;
    };
    while (state !== "completed") {
      if (signal?.aborted) {
        if (started) await link.send("Browser.cancelDownload", { guid: (started as { guid: string }).guid }).catch(() => undefined);
        throw new Error("Aborted by user stop.");
      }
      if (state === "canceled") throw new Error("The browser stopped this download. Nothing was saved.");
      if (!started && Date.now() - clicked > (options.startMs ?? 12_000)) {
        throw new Error("No download started. Take a new browser_snapshot: the page may ask something first, such as a format or a sign-in. Nothing was saved.");
      }
      // Some sites show the file in a new tab instead of saving it.
      if (!started && Date.now() - looked > 1000) {
        looked = Date.now();
        const shown = await inNewTab();
        if (shown) return shown;
      }
      if (started && Date.now() - lastNews > (options.stallMs ?? 60_000)) throw new Error("The download stopped moving. Nothing was saved.");
      await sleep(100);
    }
    const done = started as unknown as { guid: string; name: string; url: string };
    // The browser has saved it under the name it would give the person, which the first report does not always carry.
    // On Windows the browser can say "done" a moment before the file gets its final name.
    const finished = () => fs.readdirSync(temp).filter((f) => f !== "part" && !f.endsWith(".crdownload"));
    // A page can drop a second file beside it (seen on Windows: the page itself, saved as "downloads.htm"),
    // so the file under the name the browser reported is the one; a lone file under another name is taken a second later.
    let written: string[] = [];
    for (let i = 0; i < 40 && !signal?.aborted; i++) {
      const all = finished();
      const named = all.filter((f) => done.name !== "" && plainFileName(f) === done.name);
      written = named.length === 1 ? named : all;
      if (named.length === 1 || (all.length === 1 && (i >= 10 || done.name === ""))) break;
      await sleep(100);
    }
    if (written.length !== 1) {
      const found = fs.readdirSync(temp).map((f) => plainFileName(f)).join(", ") || "nothing";
      throw new Error(`The browser did not leave the downloaded file (it left: ${found.slice(0, 200)}). Nothing was saved.`);
    }
    const told = answers.get(done.url);
    const name = plainFileName(written[0]);
    return keep(path.join(temp, written[0]), folder, !path.extname(name) && told ? nameFrom(told, done.url) : name);
  } finally {
    for (const off of offs) off();
    // The person's own downloads go where they always did.
    await link.send("Browser.setDownloadBehavior", { behavior: "default" }).catch(() => undefined);
    await link.send("Network.disable").catch(() => undefined);
    sweep(temp);
  }
}

/** All words of the page, also inside frames and components. */
const PAGE_TEXT = `(() => {
  let text = '';
  const walk = (root) => {
    text += ' ' + (root.body ? root.body.innerText : Array.from(root.children).map((c) => c.innerText || '').join(' '));
    for (const n of root.querySelectorAll('*')) {
      if (n.shadowRoot) walk(n.shadowRoot);
      if (n.tagName === 'IFRAME') { try { if (n.contentDocument) walk(n.contentDocument); } catch (e) {} }
    }
  };
  walk(document);
  return text;
})()`;

/** Puts files from the computer into an upload field, an "attach" button or a drop area of the page. */
export async function attachFiles(
  link: PageLink,
  what: { selector?: string; target?: string | number },
  files: string[],
  options: { signal?: AbortSignal; waitMs?: number } = {},
): Promise<{ attached: string[]; where: string; verified: boolean; pageSays?: string }> {
  const names = files.map((f) => path.basename(f));
  const field = await link.evaluate<{ found: boolean; choices: string[]; present: boolean; accept: string; many: boolean; label: string; x: number; y: number }>(`(() => {
    const all = [];
    const walk = (root) => {
      for (const n of root.querySelectorAll('*')) {
        if (n.tagName === 'INPUT' && n.type === 'file' && !n.disabled) all.push(n);
        if (n.shadowRoot) walk(n.shadowRoot);
        if (n.tagName === 'IFRAME') { try { if (n.contentDocument) walk(n.contentDocument); } catch (e) {} }
      }
    };
    walk(document);
    const tidy = (t) => String(t || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    const named = (i) => {
      let box = i.parentElement;
      while (box && !tidy(box.innerText)) box = box.parentElement;
      return tidy(i.getAttribute('aria-label') || Array.from(i.labels || []).map((l) => l.innerText).join(' ') || (box && box.innerText) || i.name || i.id);
    };
    const isFile = (n) => n && n.tagName === 'INPUT' && n.type === 'file';
    const sel = ${JSON.stringify(what.selector ?? "")};
    const hit = sel ? (${link.finder})(sel) : null;
    let input = null;
    if (hit) {
      const el = hit.el, label = el.closest('label');
      input = isFile(el) ? el : label && isFile(label.control) ? label.control : null;
      // A hidden field usually sits right beside its button, never a whole page away.
      for (let box = el, i = 0; !input && box && i < 3 && !/^(BODY|HTML|MAIN|FORM)$/.test(box.tagName); box = box.parentElement, i++) {
        const near = Array.from(box.querySelectorAll('input')).filter((n) => isFile(n) && !n.disabled);
        if (near.length > 1) break;
        if (near.length === 1) input = near[0];
      }
    } else if (!sel && all.length === 1) input = all[0];
    window.__sdFile = input;
    const box = hit && hit.el.getBoundingClientRect();
    return {
      found: Boolean(input), present: Boolean(hit), choices: all.map(named),
      accept: input ? input.accept || '' : '', many: Boolean(input && input.multiple),
      label: input ? named(input) : hit ? tidy(hit.el.innerText || hit.el.getAttribute('aria-label')) : '',
      x: box ? box.x + box.width / 2 : 0, y: box ? box.y + box.height / 2 : 0,
    };
  })()`);
  if (what.selector && !field.present) throw new Error("There is no such place on the page. Take a new browser_snapshot. Nothing was attached.");
  if (!what.selector && !field.found) {
    throw new Error(
      field.choices.length
        ? `This page has several places for files: ${field.choices.map((c) => `"${c}"`).join(", ")}. Call again with the right one as target. Nothing was attached.`
        : "This page has no ready field for files. Give the button or area that adds a file as target. Nothing was attached.",
    );
  }

  const fits = (accept: string, many: boolean) => {
    const wrong = files.find((f) => !accepts(accept, f));
    if (wrong) throw new Error(`This place takes only ${accept}, and ${path.basename(wrong)} is something else. Offer to convert it. Nothing was attached.`);
    if (files.length > 1 && !many) throw new Error("This place takes one file at a time. Attach the first one, then look at the page again. Nothing was attached.");
  };
  const words = await link.evaluate<string>(PAGE_TEXT);
  const holder = async () => (await link.send<{ result: { objectId?: string } }>("Runtime.evaluate", { expression: "window.__sdFile" })).result.objectId;

  let way: "field" | "drop" = "field";
  if (field.found) {
    fits(field.accept, field.many);
    await link.send("DOM.setFileInputFiles", { files, objectId: await holder() });
  } else {
    // The field appears only once the button is pressed. The system window is held back and answered here.
    let chooser: { backendNodeId?: number; mode?: string } | null = null;
    const off = link.on("Page.fileChooserOpened", (p) => (chooser = p as { backendNodeId?: number; mode?: string }));
    try {
      await link.send("Page.setInterceptFileChooserDialog", { enabled: true });
      // The press itself can stay unanswered until the window it opened is dealt with, so it is not waited for first.
      let pressed = false;
      let trouble: unknown;
      const press = link.click(what.target!).then(() => (pressed = true), (err) => ((trouble = err), (pressed = true)));
      for (let i = 0, after = 0; i < 100 && !chooser && after < 15; i++, after += pressed ? 1 : 0) await sleep(100);
      if (trouble && !chooser) throw trouble;
      void press;
      const opened = chooser as { backendNodeId?: number; mode?: string } | null;
      if (opened?.backendNodeId) {
        const { object } = await link.send<{ object: { objectId: string } }>("DOM.resolveNode", { backendNodeId: opened.backendNodeId });
        const accept = await link.send<{ result: { value?: string } }>("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: "function () { window.__sdFile = this; return this.accept || ''; }", returnByValue: true });
        fits(accept.result.value ?? "", opened.mode === "selectMultiple");
        await link.send("DOM.setFileInputFiles", { files, backendNodeId: opened.backendNodeId });
      } else {
        way = "drop";
        const data = { items: [], files, dragOperationsMask: 1 };
        for (const type of ["dragEnter", "dragOver", "drop"]) {
          await link.send("Input.dispatchDragEvent", { type, x: field.x, y: field.y, data });
          await sleep(60);
        }
      }
    } finally {
      off();
      await link.send("Page.setInterceptFileChooserDialog", { enabled: false }).catch(() => undefined);
    }
  }

  // Many sites empty the field at once and show the name of the file instead.
  let verified = false;
  const until = Date.now() + (options.waitMs ?? 6000);
  while (!verified && Date.now() < until) {
    if (options.signal?.aborted) throw new Error("Aborted by user stop.");
    await sleep(200);
    const now = await link.evaluate<{ held: string[]; text: string }>(`({ held: Array.from((window.__sdFile && window.__sdFile.files) || []).map((f) => f.name), text: ${PAGE_TEXT} })`).catch(() => null);
    if (!now) continue;
    const count = (text: string, name: string) => text.split(name).length;
    verified = names.every((n) => (way === "field" && now.held.includes(n)) || count(now.text, n) > count(words, n));
  }
  const pageSays = await link
    .evaluate<string>(`Array.from(document.querySelectorAll('[role="alert"], [aria-live="assertive"], .error, .invalid-feedback')).filter((n) => n.offsetParent).map((n) => n.innerText.trim()).filter(Boolean).join(' ').slice(0, 300)`)
    .catch(() => "");
  return { attached: names, where: field.label, verified, ...(pageSays ? { pageSays } : {}) };
}

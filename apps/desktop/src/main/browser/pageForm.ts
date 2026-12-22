/**
 * Reads and fills whole web forms in one step. Fields are found by their visible label, across
 * the full page (not only the visible part), open shadow roots and same-origin iframes.
 * Nothing here submits a form.
 */
export interface PageFormField {
  field: number;
  label: string;
  type: string;
  value: string;
  required: boolean;
  options?: string[];
  /** Password, card or code field: never read and never filled. */
  protected?: boolean;
  /** Agreement or consent tick: only the user decides. */
  userDecision?: boolean;
}

export interface RawPageFormField extends PageFormField {
  inputType: string;
  name: string;
  id: string;
  autocomplete: string;
}

export interface PageFormFillEntry {
  field: number | string;
  value: string | boolean | number;
}

export interface PageFormFillResult {
  field: number | string;
  label: string;
  status: "filled" | "not_found" | "ambiguous" | "no_such_option" | "not_accepted" | "read_only" | "protected" | "needs_user";
  value?: string;
  options?: string[];
}

const CONSENT_RE =
  /(?<!\p{L})(?:agree|accept|consent|terms|declare|certify|i confirm|соглас|принимаю|подтверждаю|услови|персональн|згод|погоджу|приймаю|підтверджую)/iu;

export function isConsentLabel(label: string): boolean {
  return CONSENT_RE.test(label);
}

/** Picks the field a request means: its number, an exact label, or the only label containing the text. */
export function matchFormField(
  fields: PageFormField[],
  wanted: number | string,
): { field?: PageFormField; ambiguous?: string[] } {
  const text = String(wanted).trim();
  if (typeof wanted === "number" || /^\d+$/.test(text)) {
    return { field: fields.find((f) => f.field === Number(text)) };
  }
  const norm = (s: string) => s.toLowerCase().replace(/[*:\s]+/g, " ").trim();
  const query = norm(text);
  if (!query) return {};
  const exact = fields.filter((f) => norm(f.label) === query);
  const found = exact.length > 0 ? exact : fields.filter((f) => norm(f.label).includes(query));
  if (found.length === 1) return { field: found[0] };
  return found.length > 1 ? { ambiguous: found.map((f) => `${f.field}: ${f.label}`) } : {};
}

/** In-page: lists the fields and remembers their elements in window.__sdForm. */
export const READ_FORM_SCRIPT = String.raw`(() => {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const groups = [];
  const labelOf = (el) => {
    const root = el.getRootNode();
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
      .map((id) => root.getElementById && root.getElementById(id)).filter(Boolean).map((n) => n.textContent).join(' ');
    const own = Array.from(el.labels || []).map((l) => {
      const c = l.cloneNode(true);
      c.querySelectorAll('input,select,textarea,button').forEach((n) => n.remove());
      return c.textContent;
    }).join(' ');
    return clean(by) || clean(el.getAttribute('aria-label')) || clean(own) || clean(el.getAttribute('placeholder')) ||
      clean(el.getAttribute('title')) || clean(el.getAttribute('name')) || clean(el.id);
  };
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (el.tagName === 'IFRAME') { try { if (el.contentDocument) visit(el.contentDocument); } catch (e) {} continue; }
      const tag = el.tagName;
      const editable = el.isContentEditable && !(el.parentElement && el.parentElement.isContentEditable);
      if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA' && !editable) continue;
      const type = tag === 'INPUT' ? el.type : tag === 'SELECT' ? 'select' : 'text';
      if (['hidden', 'submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
      const tick = type === 'checkbox' || type === 'radio';
      // Styled ticks are often invisible themselves while their label is shown.
      const seen = tick && el.labels && el.labels[0] ? el.labels[0] : el;
      const st = el.ownerDocument.defaultView.getComputedStyle(seen);
      if (st.visibility === 'hidden' || seen.getClientRects().length === 0) continue;
      if (type === 'radio' && el.name) {
        const g = groups.find((x) => x.type === 'radio' && x.els[0].name === el.name && x.els[0].form === el.form && x.els[0].getRootNode() === el.getRootNode());
        if (g) { g.els.push(el); continue; }
      }
      groups.push({ type, els: [el] });
    }
  };
  visit(document);
  window.__sdForm = groups;
  return groups.map((g, i) => {
    const el = g.els[0];
    let label = labelOf(el), value, options;
    if (g.type === 'radio') {
      const set = el.closest('fieldset'), legend = set && set.querySelector('legend');
      const rg = el.closest('[role="radiogroup"]');
      label = clean(legend && legend.textContent) || (rg && labelOf(rg)) || clean(el.name) || label;
      options = g.els.map(labelOf);
      value = options[g.els.findIndex((x) => x.checked)] || '';
    } else if (g.type === 'checkbox') value = el.checked ? 'yes' : 'no';
    else if (g.type === 'select') {
      options = Array.from(el.options).filter((o) => !o.disabled).map((o) => clean(o.text)).slice(0, 60);
      value = Array.from(el.selectedOptions).map((o) => clean(o.text)).join(', ');
    } else value = 'value' in el ? el.value : el.innerText;
    return { field: i + 1, label, type: g.type, value: String(value || '').slice(0, 200), required: Boolean(el.required), options,
      inputType: el.type || '', name: el.getAttribute('name') || '', id: el.id || '', autocomplete: el.getAttribute('autocomplete') || '' };
  });
})()`;

/** In-page: sets one remembered field and reads back what the page kept. */
export function fillFieldScript(field: number, value: PageFormFillEntry["value"]): string {
  return String.raw`((index, wanted) => {
  const g = (window.__sdForm || [])[index];
  if (!g || !g.els[0].isConnected) return { status: 'not_found' };
  const el = g.els[0], win = el.ownerDocument.defaultView;
  const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const fire = (n) => ['input', 'change'].forEach((t) => n.dispatchEvent(new win.Event(t, { bubbles: true, composed: true })));
  const pick = (names) => {
    const w = norm(wanted), exact = names.findIndex((n) => norm(n) === w);
    if (exact >= 0) return exact;
    const part = names.map((n, i) => (norm(n).includes(w) ? i : -1)).filter((i) => i >= 0);
    return w && part.length === 1 ? part[0] : -1;
  };
  const textOf = (n) => (n.labels && n.labels[0] ? n.labels[0].textContent : n.getAttribute('aria-label') || n.value).replace(/\s+/g, ' ').trim();
  if (el.matches(':disabled') || el.readOnly) return { status: 'read_only' };
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  if (g.type === 'radio') {
    const names = g.els.map(textOf), i = pick(names);
    if (i < 0) return { status: 'no_such_option', options: names };
    if (!g.els[i].checked) g.els[i].click();
    return { status: g.els[i].checked ? 'filled' : 'not_accepted', value: names[i] };
  }
  if (g.type === 'checkbox') {
    const on = wanted === true || /^(true|yes|on|1|да|так)$/i.test(String(wanted).trim());
    if (el.checked !== on) el.click();
    return { status: el.checked === on ? 'filled' : 'not_accepted', value: el.checked ? 'yes' : 'no' };
  }
  if (g.type === 'select') {
    const opts = Array.from(el.options).filter((o) => !o.disabled), names = opts.map((o) => o.text.replace(/\s+/g, ' ').trim());
    let i = pick(names);
    if (i < 0) i = opts.findIndex((o) => o.value !== '' && norm(o.value) === norm(wanted));
    if (i < 0) return { status: 'no_such_option', options: names.slice(0, 60) };
    opts[i].selected = true; fire(el);
    return { status: opts[i].selected ? 'filled' : 'not_accepted', value: names[i] };
  }
  let text = String(wanted);
  if (g.type === 'date') text = text.trim().replace(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/, (m, d, mo, y) => y + '-' + mo.padStart(2, '0') + '-' + d.padStart(2, '0'));
  if (g.type === 'number') text = text.replace(/[\s\u00a0]/g, '').replace(',', '.');
  el.focus();
  if (!('value' in el)) {
    const sel = win.getSelection(); sel.selectAllChildren(el);
    el.ownerDocument.execCommand('insertText', false, text);
    return { status: norm(el.innerText) === norm(text) ? 'filled' : 'not_accepted', value: el.innerText.slice(0, 200) };
  }
  // The native setter lets React and similar libraries notice the change.
  const proto = el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
  fire(el); el.blur();
  // Phone and card masks may add spaces or brackets, so compare letters and digits only.
  const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const kept = bare(el.value) === bare(text) || (bare(text) !== '' && bare(el.value).endsWith(bare(text)));
  return { status: kept ? 'filled' : 'not_accepted', value: el.value.slice(0, 200) };
})(${field - 1}, ${JSON.stringify(value)})`;
}

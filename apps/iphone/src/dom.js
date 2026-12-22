/**
 * SayDone iPhone — DOM discovery, matching, disambiguation, safe input filling & readable text extraction.
 */

import { isSensitiveElement } from "./safety.js";

function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ё]/g, "е")
    .replace(/[«»"'.,!?:;()\[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.closest && el.closest("[data-saydone-root='1']")) return false;
  let style;
  try {
    style = window.getComputedStyle(el);
  } catch {
    return false;
  }
  if (!style || style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (!rect || rect.width < 2 || rect.height < 2) return false;
  return true;
}

export function getElementLabel(el) {
  if (!el) return "";
  const parts = [];
  const aria = el.getAttribute("aria-label");
  if (aria) parts.push(aria);
  const title = el.getAttribute("title");
  if (title) parts.push(title);
  const placeholder = el.getAttribute("placeholder");
  if (placeholder) parts.push(placeholder);

  // Associated <label>
  try {
    if (el.labels && el.labels.length > 0) {
      for (const lbl of el.labels) {
        if (lbl.textContent) parts.push(lbl.textContent);
      }
    } else if (el.id && el.ownerDocument) {
      const lbl = el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl && lbl.textContent) parts.push(lbl.textContent);
    }
    const parentLabel = el.closest && el.closest("label");
    if (parentLabel && parentLabel.textContent) parts.push(parentLabel.textContent);
  } catch {
    // ignore
  }

  const tag = (el.tagName || "").toLowerCase();
  if (tag === "input") {
    const t = (el.getAttribute("type") || "").toLowerCase();
    if (t === "submit" || t === "button" || t === "reset") {
      const v = el.getAttribute("value");
      if (v) parts.push(v);
    }
    const name = el.getAttribute("name");
    if (name) parts.push(name.replace(/[_-]+/g, " "));
  } else {
    const txt = (el.innerText || el.textContent || "").trim();
    if (txt) parts.push(txt.slice(0, 140));
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function getDisplayTitle(el) {
  const aria = el.getAttribute("aria-label");
  const placeholder = el.getAttribute("placeholder");
  const tag = (el.tagName || "").toLowerCase();
  let txt = "";
  if (tag === "input" || tag === "textarea" || tag === "select") {
    if (el.labels && el.labels.length > 0) {
      txt = (el.labels[0].textContent || "").trim();
    }
    if (!txt) txt = aria || placeholder || el.getAttribute("name") || tag;
  } else {
    txt = (el.innerText || el.textContent || "").trim() || aria || el.getAttribute("title") || tag;
  }
  txt = txt.replace(/\s+/g, " ").trim();
  return txt.length > 48 ? txt.slice(0, 47) + "…" : txt;
}

function scoreMatch(labelRaw, queryRaw) {
  const label = normalizeText(labelRaw);
  const query = normalizeText(queryRaw);
  if (!label || !query) return 0;

  if (label === query) return 100;
  if (label.startsWith(query + " ") || label.startsWith(query)) return 86;

  // Word-level exact inclusion
  const lWords = label.split(" ");
  const qWords = query.split(" ");
  if (qWords.every((qw) => lWords.includes(qw))) {
    return 80 - Math.min(20, (lWords.length - qWords.length) * 3);
  }

  if (label.includes(query)) return 68;

  // Prefix word match (handles Russian inflections like "поиска" vs "поиск", "отправить" vs "отправ")
  let hits = 0;
  for (const qw of qWords) {
    const stem = qw.length >= 5 ? qw.slice(0, qw.length - 1) : qw;
    if (lWords.some((lw) => lw.startsWith(stem) || (lw.length >= 5 && qw.startsWith(lw.slice(0, lw.length - 1))))) {
      hits++;
    }
  }
  if (hits === qWords.length) return 56;
  if (hits > 0 && hits / qWords.length >= 0.6) return 40;

  return 0;
}

/**
 * Find clickable elements matching a query.
 * Returns { matches: Array<{ el, score, title, sensitive, sensitiveReason }>, blockedMatch: object | null }
 */
export function findClickableMatches(query) {
  const selector = [
    "a[href]",
    "button",
    "input[type='button']",
    "input[type='submit']",
    "input[type='reset']",
    "[role='button']",
    "[role='link']",
    "[role='tab']",
    "[role='menuitem']",
    "summary",
    "label",
  ].join(",");

  const nodes = Array.from(document.querySelectorAll(selector));
  const scored = [];
  const seen = new Set();

  for (const el of nodes) {
    if (seen.has(el) || !isElementVisible(el)) continue;
    seen.add(el);
    const label = getElementLabel(el);
    const score = scoreMatch(label, query);
    if (score >= 40) {
      const sens = isSensitiveElement(el);
      scored.push({
        el,
        score,
        title: getDisplayTitle(el),
        sensitive: sens.sensitive,
        sensitiveReason: sens.reason,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { matches: [], blockedMatch: null };

  const topScore = scored[0].score;
  const close = scored.filter((item) => item.score >= topScore - 10).slice(0, 6);
  const blocked = close.find((item) => item.sensitive);
  const safe = close.filter((item) => !item.sensitive);

  return {
    matches: safe,
    blockedMatch: safe.length === 0 && blocked ? blocked : null,
  };
}

/**
 * Find editable input/textarea/contenteditable elements matching a field name.
 */
export function findFieldMatches(fieldQuery) {
  const selector = [
    "input:not([type='hidden']):not([type='submit']):not([type='button']):not([type='reset']):not([type='checkbox']):not([type='radio']):not([type='file'])",
    "textarea",
    "[contenteditable='true']",
    "[role='textbox']",
    "[role='searchbox']",
  ].join(",");

  const nodes = Array.from(document.querySelectorAll(selector));
  const scored = [];

  for (const el of nodes) {
    if (!isElementVisible(el)) continue;
    const label = getElementLabel(el);
    const score = scoreMatch(label, fieldQuery);
    if (score >= 40) {
      const sens = isSensitiveElement(el);
      scored.push({
        el,
        score,
        title: getDisplayTitle(el),
        sensitive: sens.sensitive,
        sensitiveReason: sens.reason,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { matches: [], blockedMatch: null };

  const topScore = scored[0].score;
  const close = scored.filter((item) => item.score >= topScore - 10).slice(0, 6);
  const blocked = close.find((item) => item.sensitive);
  const safe = close.filter((item) => !item.sensitive);

  return {
    matches: safe,
    blockedMatch: safe.length === 0 && blocked ? blocked : null,
  };
}

export function findSearchInput() {
  const candidates = Array.from(
    document.querySelectorAll(
      "input[type='search'], [role='searchbox'], input[name*='search' i], input[name='q'], input[placeholder*='search' i], input[placeholder*='поиск' i], input[aria-label*='search' i], input[aria-label*='поиск' i]",
    ),
  );
  for (const el of candidates) {
    if (!isElementVisible(el)) continue;
    if (isSensitiveElement(el).sensitive) continue;
    return el;
  }
  return null;
}

/**
 * Safely fill a non-sensitive input/textarea/contenteditable and fire input/change events.
 */
export function fillElementSafely(el, text) {
  const sens = isSensitiveElement(el);
  if (sens.sensitive) {
    return { ok: false, reason: sens.reason };
  }

  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }

  const tag = (el.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea") {
    const proto =
      tag === "textarea" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) {
      setter.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (el.isContentEditable) {
    el.textContent = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return { ok: true };
}

export function clickElementSafely(el) {
  const sens = isSensitiveElement(el);
  if (sens.sensitive) {
    return { ok: false, reason: sens.reason };
  }
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  el.click();
  return { ok: true };
}

/**
 * Extract readable visible page text for speechSynthesis without reading any input values.
 */
export function extractReadableText(maxChars = 2400) {
  const root =
    document.querySelector("article") ||
    document.querySelector("main") ||
    document.body;
  if (!root) return "";

  const blocks = root.querySelectorAll("h1, h2, h3, p, li");
  const chunks = [];
  let total = 0;

  for (const node of blocks) {
    if (!isElementVisible(node)) continue;
    if (node.closest("nav, footer, header, aside, [data-saydone-root='1']")) continue;
    // Skip nodes that contain password/form inputs
    if (node.querySelector("input, textarea, select")) continue;
    const t = (node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
    if (t.length < 3) continue;
    chunks.push(t);
    total += t.length + 2;
    if (total >= maxChars) break;
  }

  if (chunks.length === 0) {
    const fallback = (document.title || "").trim();
    return fallback;
  }

  return chunks.join(". ").slice(0, maxChars);
}

export function getAccurateTargetRect(el) {
  if (!el || !el.isConnected) return null;
  const rect = el.getBoundingClientRect();
  if (!rect || rect.width < 2 || rect.height < 2) return null;
  const vw = window.innerWidth || document.documentElement.clientWidth || 390;
  const vh = window.innerHeight || document.documentElement.clientHeight || 844;
  // Hide if completely offscreen
  if (rect.right < 0 || rect.left > vw || rect.bottom < 0 || rect.top > vh) {
    return null;
  }
  let radius = 8;
  try {
    const cs = window.getComputedStyle(el);
    const parsed = parseFloat(cs.borderTopLeftRadius || "8");
    if (Number.isFinite(parsed)) radius = parsed;
  } catch {
    // ignore
  }
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    radius,
  };
}

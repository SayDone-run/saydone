/**
 * SayDone iPhone — Shadow DOM UI (draggable 40px Orbit Core with 44px tap target,
 * compact obsidian/white/silver input bar, target follower outline, disambiguation, confirmation).
 */

import { createOrbitCore } from "./orbit.js";
import { getAccurateTargetRect } from "./dom.js";

const STYLES = `
:host {
  all: initial;
  --sd-font: "Inter Tight", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif;
  --sd-bg: rgba(11, 12, 16, 0.94);
  --sd-bg-solid: #0b0c10;
  --sd-ink: #f5f6f8;
  --sd-silver: rgba(224, 228, 236, 0.74);
  --sd-line: rgba(255, 255, 255, 0.13);
  --sd-safe-top: env(safe-area-inset-top, 0px);
  --sd-safe-right: env(safe-area-inset-right, 0px);
  --sd-safe-bottom: env(safe-area-inset-bottom, 0px);
  --sd-safe-left: env(safe-area-inset-left, 0px);
}

* {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}

.sd-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483646;
  font-family: var(--sd-font);
  font-weight: 300;
  letter-spacing: -0.015em;
  color: var(--sd-ink);
}

.sd-orb-btn {
  position: fixed;
  width: 44px;
  height: 44px;
  padding: 2px;
  margin: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  touch-action: none;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition: left 240ms cubic-bezier(0.22, 1, 0.36, 1), top 240ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms ease;
  filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.45));
}

.sd-orb-btn.dragging {
  transition: none;
  transform: scale(1.06);
}

.sd-orb-btn:active {
  transform: scale(0.95);
}

.sd-orb-canvas {
  display: block;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  pointer-events: none;
}

.sd-outline {
  position: fixed;
  pointer-events: none;
  border: 1.5px solid rgba(22, 24, 30, 0.78);
  box-shadow: 0 0 0 1px rgba(245, 247, 250, 0.88), 0 4px 16px rgba(0, 0, 0, 0.12);
  opacity: 0;
  transition: opacity 160ms ease, left 140ms ease, top 140ms ease, width 140ms ease, height 140ms ease;
}

.sd-outline.visible {
  opacity: 1;
}

.sd-outline.confirm-mode {
  border-color: rgba(218, 96, 76, 0.92);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.85), 0 4px 16px rgba(218, 96, 76, 0.22);
}

.sd-choice-box {
  position: fixed;
  pointer-events: none;
  border: 1.25px solid rgba(226, 230, 238, 0.82);
  border-radius: 8px;
}

.sd-choice-num {
  position: absolute;
  top: -10px;
  left: -10px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--sd-bg-solid);
  color: var(--sd-ink);
  font-size: 11px;
  font-weight: 500;
  line-height: 20px;
  text-align: center;
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.sd-panel {
  position: fixed;
  left: calc(12px + var(--sd-safe-left));
  right: calc(12px + var(--sd-safe-right));
  bottom: calc(14px + var(--sd-safe-bottom));
  max-width: 440px;
  margin: 0 auto;
  padding: 12px 14px;
  border-radius: 20px;
  background: var(--sd-bg);
  -webkit-backdrop-filter: blur(22px) saturate(140%);
  backdrop-filter: blur(22px) saturate(140%);
  border: 1px solid var(--sd-line);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.52);
  pointer-events: auto;
  display: none;
  flex-direction: column;
  gap: 10px;
}

.sd-panel.open {
  display: flex;
}

.sd-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 20px;
}

.sd-status {
  font-size: 13px;
  font-weight: 300;
  color: var(--sd-silver);
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: none;
  border: 0;
  padding: 0;
}

.sd-status.shimmer {
  background: linear-gradient(90deg, rgba(205, 210, 222, 0.55) 0%, #ffffff 50%, rgba(205, 210, 222, 0.55) 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: sd-shimmer 1.8s linear infinite;
}

@keyframes sd-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}

.sd-close-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--sd-silver);
  font-family: var(--sd-font);
  font-size: 18px;
  font-weight: 300;
  line-height: 1;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.sd-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sd-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.05);
  color: var(--sd-ink);
  font-family: var(--sd-font);
  font-size: 16px;
  font-weight: 300;
  letter-spacing: -0.015em;
  outline: none;
}

.sd-input::placeholder {
  color: rgba(215, 220, 232, 0.45);
}

.sd-input:focus {
  border-color: rgba(255, 255, 255, 0.32);
}

.sd-icon-btn {
  appearance: none;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border-radius: 999px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.07);
  color: var(--sd-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}

.sd-icon-btn.primary {
  background: #f5f6f8;
  color: #0b0c10;
  border-color: transparent;
}

.sd-icon-btn.active {
  background: rgba(164, 242, 118, 0.2);
  border-color: rgba(164, 242, 118, 0.55);
  color: #d8f8c4;
}

.sd-confirm-bar,
.sd-choices-bar {
  display: none;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--sd-line);
}

.sd-confirm-bar.open,
.sd-choices-bar.open {
  display: flex;
}

.sd-confirm-text {
  font-size: 14px;
  font-weight: 400;
  color: var(--sd-ink);
  line-height: 1.35;
}

.sd-confirm-actions {
  display: flex;
  gap: 8px;
}

.sd-action-btn {
  flex: 1;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.06);
  color: var(--sd-ink);
  font-family: var(--sd-font);
  font-size: 14px;
  font-weight: 400;
  cursor: pointer;
}

.sd-action-btn.confirm {
  background: #f5f6f8;
  color: #0b0c10;
  border-color: transparent;
  font-weight: 500;
}

.sd-choice-btn {
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--sd-line);
  background: rgba(255, 255, 255, 0.05);
  color: var(--sd-ink);
  font-family: var(--sd-font);
  font-size: 14px;
  font-weight: 300;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}

.sd-choice-idx {
  color: var(--sd-silver);
  font-size: 12px;
  font-weight: 500;
  min-width: 16px;
}
`;

function injectStyles(shadowRoot) {
  try {
    if (typeof CSSStyleSheet !== "undefined" && "adoptedStyleSheets" in shadowRoot) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      shadowRoot.adoptedStyleSheets = [sheet];
      return;
    }
  } catch {
    // Fallback to <style>
  }
  try {
    const style = document.createElement("style");
    style.textContent = STYLES;
    shadowRoot.appendChild(style);
  } catch {
    // Strict CSP fallback: nothing thrown
  }
}

function createSvgIcon(pathD, size = 18) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", pathD);
  svg.appendChild(path);
  return svg;
}

export function createSayDoneUI({ onCommand, onStop }) {
  const host = document.createElement("div");
  host.setAttribute("data-saydone-root", "1");
  host.style.cssText = "all: initial; position: fixed; z-index: 2147483646; pointer-events: none;";

  const shadow = host.attachShadow({ mode: "open" });
  injectStyles(shadow);

  const layer = document.createElement("div");
  layer.className = "sd-layer";
  shadow.appendChild(layer);

  // Target outline
  const outline = document.createElement("div");
  outline.className = "sd-outline";
  layer.appendChild(outline);

  // Disambiguation overlays container
  const choiceOverlays = document.createElement("div");
  layer.appendChild(choiceOverlays);

  // Draggable 44px orb button with 40px micro-dot canvas
  const orbBtn = document.createElement("button");
  orbBtn.type = "button";
  orbBtn.className = "sd-orb-btn";
  orbBtn.setAttribute("aria-label", "SayDone");
  const canvas = document.createElement("canvas");
  canvas.className = "sd-orb-canvas";
  orbBtn.appendChild(canvas);
  layer.appendChild(orbBtn);

  const orbit = createOrbitCore(canvas, 40);

  // Compact input panel
  const panel = document.createElement("div");
  panel.className = "sd-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "SayDone");

  const topRow = document.createElement("div");
  topRow.className = "sd-top-row";
  const statusEl = document.createElement("div");
  statusEl.className = "sd-status";
  statusEl.textContent = "SayDone · диктуйте с клавиатуры или введите команду";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sd-close-btn";
  closeBtn.setAttribute("aria-label", "Закрыть");
  closeBtn.textContent = "×";
  topRow.appendChild(statusEl);
  topRow.appendChild(closeBtn);
  panel.appendChild(topRow);

  const inputRow = document.createElement("form");
  inputRow.className = "sd-input-row";
  const input = document.createElement("input");
  input.type = "text";
  input.className = "sd-input";
  input.autocomplete = "off";
  input.autocapitalize = "sentences";
  input.placeholder = "Прокрути вниз, нажми…, введи…";
  input.setAttribute("aria-label", "Команда SayDone");
  inputRow.appendChild(input);

  // Offer mic button ONLY if SpeechRecognition is genuinely available
  const SpeechRec =
    typeof window !== "undefined" &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);
  let micBtn = null;
  let recognition = null;
  let isListening = false;

  if (typeof SpeechRec === "function") {
    micBtn = document.createElement("button");
    micBtn.type = "button";
    micBtn.className = "sd-icon-btn";
    micBtn.setAttribute("aria-label", "Голосовой ввод");
    micBtn.appendChild(
      createSvgIcon("M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v3"),
    );
    inputRow.appendChild(micBtn);
  }

  const runBtn = document.createElement("button");
  runBtn.type = "submit";
  runBtn.className = "sd-icon-btn primary";
  runBtn.setAttribute("aria-label", "Выполнить");
  runBtn.appendChild(createSvgIcon("M5 12h14 M13 5l7 7-7 7"));
  inputRow.appendChild(runBtn);
  panel.appendChild(inputRow);

  // Confirmation bar
  const confirmBar = document.createElement("div");
  confirmBar.className = "sd-confirm-bar";
  const confirmText = document.createElement("div");
  confirmText.className = "sd-confirm-text";
  const confirmActions = document.createElement("div");
  confirmActions.className = "sd-confirm-actions";
  const confirmCancelBtn = document.createElement("button");
  confirmCancelBtn.type = "button";
  confirmCancelBtn.className = "sd-action-btn";
  confirmCancelBtn.textContent = "Отмена";
  const confirmOkBtn = document.createElement("button");
  confirmOkBtn.type = "button";
  confirmOkBtn.className = "sd-action-btn confirm";
  confirmOkBtn.textContent = "Подтвердить";
  confirmActions.appendChild(confirmCancelBtn);
  confirmActions.appendChild(confirmOkBtn);
  confirmBar.appendChild(confirmText);
  confirmBar.appendChild(confirmActions);
  panel.appendChild(confirmBar);

  // Disambiguation choices bar
  const choicesBar = document.createElement("div");
  choicesBar.className = "sd-choices-bar";
  panel.appendChild(choicesBar);

  layer.appendChild(panel);

  // Positioning & Drag state
  const ORB_SIZE = 44;
  const EDGE = 12;
  const GAP = 10;
  const OUTLINE_PAD = 4;

  let isOpen = false;
  let trackedTarget = null;
  let trackedConfirmMode = false;
  let pendingConfirm = null;
  let activeChoices = [];
  let userPos = null; // { x, y } when dragged

  function getViewport() {
    const vv = window.visualViewport;
    return {
      w: vv ? vv.width : window.innerWidth || 390,
      h: vv ? vv.height : window.innerHeight || 844,
    };
  }

  function clampOrb(x, y) {
    const { w, h } = getViewport();
    return {
      x: Math.max(EDGE, Math.min(w - ORB_SIZE - EDGE, x)),
      y: Math.max(EDGE + 10, Math.min(h - ORB_SIZE - EDGE - 16, y)),
    };
  }

  function getRestPos() {
    if (userPos) return clampOrb(userPos.x, userPos.y);
    const { w, h } = getViewport();
    return clampOrb(w - ORB_SIZE - EDGE, h - ORB_SIZE - 96);
  }

  function setOrbCoords(x, y) {
    const p = clampOrb(x, y);
    orbBtn.style.left = Math.round(p.x) + "px";
    orbBtn.style.top = Math.round(p.y) + "px";
  }

  function updateTrackedTarget() {
    if (!trackedTarget) {
      outline.classList.remove("visible", "confirm-mode");
      return;
    }
    const rect = getAccurateTargetRect(trackedTarget);
    if (!rect) {
      outline.classList.remove("visible", "confirm-mode");
      return;
    }

    const { w, h } = getViewport();
    const fx = Math.max(2, rect.x - OUTLINE_PAD);
    const fy = Math.max(2, rect.y - OUTLINE_PAD);
    const fw = Math.min(w - fx - 2, rect.width + OUTLINE_PAD * 2);
    const fh = Math.min(h - fy - 2, rect.height + OUTLINE_PAD * 2);
    const fr = Math.min(20, Math.max(6, rect.radius + OUTLINE_PAD));

    outline.style.left = fx.toFixed(1) + "px";
    outline.style.top = fy.toFixed(1) + "px";
    outline.style.width = fw.toFixed(1) + "px";
    outline.style.height = fh.toFixed(1) + "px";
    outline.style.borderRadius = fr.toFixed(1) + "px";
    outline.classList.add("visible");
    outline.classList.toggle("confirm-mode", trackedConfirmMode);

    // Move sphere beside the target (never covering it): left, right, above, below
    const midY = Math.max(EDGE, Math.min(h - ORB_SIZE - EDGE, fy + fh / 2 - ORB_SIZE / 2));
    const midX = Math.max(EDGE, Math.min(w - ORB_SIZE - EDGE, fx + fw / 2 - ORB_SIZE / 2));
    let ox, oy;
    if (fx - GAP - ORB_SIZE >= EDGE) {
      ox = fx - GAP - ORB_SIZE;
      oy = midY;
    } else if (fx + fw + GAP + ORB_SIZE <= w - EDGE) {
      ox = fx + fw + GAP;
      oy = midY;
    } else if (fy - GAP - ORB_SIZE >= EDGE) {
      ox = midX;
      oy = fy - GAP - ORB_SIZE;
    } else {
      ox = midX;
      oy = Math.min(h - ORB_SIZE - EDGE, fy + fh + GAP);
    }
    setOrbCoords(ox, oy);
  }

  function renderChoiceOverlays() {
    choiceOverlays.textContent = "";
    activeChoices.forEach((item, idx) => {
      const rect = getAccurateTargetRect(item.el);
      if (!rect) return;
      const box = document.createElement("div");
      box.className = "sd-choice-box";
      box.style.left = Math.max(2, rect.x - 3) + "px";
      box.style.top = Math.max(2, rect.y - 3) + "px";
      box.style.width = rect.width + 6 + "px";
      box.style.height = rect.height + 6 + "px";
      const num = document.createElement("span");
      num.className = "sd-choice-num";
      num.textContent = String(idx + 1);
      box.appendChild(num);
      choiceOverlays.appendChild(box);
    });
  }

  function onViewportChange() {
    if (trackedTarget) {
      updateTrackedTarget();
    } else {
      const p = getRestPos();
      setOrbCoords(p.x, p.y);
    }
    if (activeChoices.length > 0) {
      renderChoiceOverlays();
    }
  }

  window.addEventListener("scroll", onViewportChange, { capture: true, passive: true });
  window.addEventListener("resize", onViewportChange, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", onViewportChange);
    window.visualViewport.addEventListener("scroll", onViewportChange);
  }

  // Initial placement
  const initPos = getRestPos();
  setOrbCoords(initPos.x, initPos.y);

  // Drag + Tap handling on orbBtn
  let dragStart = null;
  let moved = false;

  orbBtn.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    try { orbBtn.setPointerCapture?.(e.pointerId); } catch { /* WebKit synthetic pointer */ }
    const rect = orbBtn.getBoundingClientRect();
    dragStart = {
      px: e.clientX,
      py: e.clientY,
      ox: rect.left,
      oy: rect.top,
    };
    moved = false;
  });

  orbBtn.addEventListener("pointermove", (e) => {
    if (!dragStart) return;
    const dx = e.clientX - dragStart.px;
    const dy = e.clientY - dragStart.py;
    if (!moved && Math.hypot(dx, dy) > 7) {
      moved = true;
      orbBtn.classList.add("dragging");
      trackedTarget = null;
      outline.classList.remove("visible", "confirm-mode");
    }
    if (moved) {
      const p = clampOrb(dragStart.ox + dx, dragStart.oy + dy);
      userPos = p;
      setOrbCoords(p.x, p.y);
    }
  });

  const endDrag = (e) => {
    if (!dragStart) return;
    orbBtn.classList.remove("dragging");
    if (moved) {
      // Snap gently to nearest left or right edge
      const { w } = getViewport();
      const cur = userPos || getRestPos();
      const snapX = cur.x + ORB_SIZE / 2 < w / 2 ? EDGE : w - ORB_SIZE - EDGE;
      userPos = clampOrb(snapX, cur.y);
      setOrbCoords(userPos.x, userPos.y);
    } else {
      togglePanel();
    }
    dragStart = null;
    try {
      orbBtn.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  orbBtn.addEventListener("pointerup", endDrag);
  orbBtn.addEventListener("pointercancel", () => {
    dragStart = null;
    orbBtn.classList.remove("dragging");
  });

  function setStatus(text, shimmer = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle("shimmer", Boolean(shimmer));
  }

  function clearConfirm() {
    pendingConfirm = null;
    confirmBar.classList.remove("open");
    trackedConfirmMode = false;
  }

  function clearChoices() {
    activeChoices = [];
    choicesBar.textContent = "";
    choicesBar.classList.remove("open");
    choiceOverlays.textContent = "";
  }

  function openPanel() {
    isOpen = true;
    panel.classList.add("open");
    setTimeout(() => {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
    }, 30);
  }

  function closePanel() {
    isOpen = false;
    panel.classList.remove("open");
    stopListening();
    clearConfirm();
    clearChoices();
    trackedTarget = null;
    outline.classList.remove("visible", "confirm-mode");
    const p = getRestPos();
    setOrbCoords(p.x, p.y);
    orbit.setState("idle");
  }

  function togglePanel() {
    if (isOpen) closePanel();
    else openPanel();
  }

  closeBtn.addEventListener("click", () => {
    onStop?.();
    closePanel();
  });

  inputRow.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = input.value.trim();
    if (!val) return;
    input.value = "";
    clearConfirm();
    clearChoices();
    onCommand?.(val);
  });

  confirmCancelBtn.addEventListener("click", () => {
    const fn = pendingConfirm?.onCancel;
    clearConfirm();
    trackedTarget = null;
    outline.classList.remove("visible", "confirm-mode");
    orbit.setState("idle");
    setStatus("Отменено");
    fn?.();
  });

  confirmOkBtn.addEventListener("click", () => {
    const fn = pendingConfirm?.onConfirm;
    clearConfirm();
    fn?.();
  });

  function stopListening() {
    if (recognition && isListening) {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }
    isListening = false;
    if (micBtn) micBtn.classList.remove("active");
  }

  if (micBtn && SpeechRec) {
    micBtn.addEventListener("click", () => {
      if (isListening) {
        stopListening();
        orbit.setState("idle");
        setStatus("Готово");
        return;
      }
      try {
        recognition = new SpeechRec();
        recognition.lang = navigator.language || "ru-RU";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        isListening = true;
        micBtn.classList.add("active");
        orbit.setState("listening");
        setStatus("Слушаю…", true);

        recognition.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
          stopListening();
          if (transcript) {
            input.value = transcript;
            onCommand?.(transcript);
          } else {
            orbit.setState("idle");
            setStatus("Не расслышал");
          }
        };
        recognition.onerror = () => {
          stopListening();
          orbit.setState("idle");
          setStatus("Диктовка недоступна — используйте микрофон на клавиатуре");
        };
        recognition.onend = () => {
          stopListening();
        };
        recognition.start();
      } catch {
        stopListening();
        orbit.setState("idle");
        setStatus("Используйте микрофон на клавиатуре");
      }
    });
  }

  return {
    host,
    shadow,
    openPanel,
    closePanel,
    setStatus,
    setState(s) {
      orbit.setState(s);
    },
    followTarget(el, confirmMode = false) {
      trackedTarget = el;
      trackedConfirmMode = confirmMode;
      try {
        const r = el.getBoundingClientRect();
        const { h } = getViewport();
        const panelReserve = isOpen ? 230 : 80;
        if (r.bottom > h - panelReserve || r.top < 24) {
          const targetY = window.scrollY + r.top - Math.max(48, (h - panelReserve - r.height) * 0.45);
          window.scrollTo({ top: Math.max(0, targetY), behavior: "instant" });
        }
      } catch {
        // ignore
      }
      updateTrackedTarget();
    },
    clearTarget() {
      trackedTarget = null;
      trackedConfirmMode = false;
      outline.classList.remove("visible", "confirm-mode");
      const p = getRestPos();
      setOrbCoords(p.x, p.y);
    },
    askConfirm(label, onConfirm, onCancel) {
      clearChoices();
      pendingConfirm = { onConfirm, onCancel };
      confirmText.textContent = label;
      confirmBar.classList.add("open");
      if (!isOpen) openPanel();
      orbit.setState("confirm");
      setStatus("Требуется подтверждение");
    },
    showChoices(items, onPick) {
      clearConfirm();
      activeChoices = items;
      choicesBar.textContent = "";
      items.forEach((item, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sd-choice-btn";
        const num = document.createElement("span");
        num.className = "sd-choice-idx";
        num.textContent = String(idx + 1);
        const txt = document.createElement("span");
        txt.textContent = item.title || "Элемент";
        btn.appendChild(num);
        btn.appendChild(txt);
        btn.addEventListener("click", () => {
          clearChoices();
          onPick(item);
        });
        choicesBar.appendChild(btn);
      });
      choicesBar.classList.add("open");
      renderChoiceOverlays();
      if (!isOpen) openPanel();
      orbit.setState("thinking");
      setStatus(`Найдено ${items.length} варианта — выберите`);
    },
    destroy() {
      stopListening();
      orbit.destroy();
      window.removeEventListener("scroll", onViewportChange, { capture: true });
      window.removeEventListener("resize", onViewportChange);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", onViewportChange);
        window.visualViewport.removeEventListener("scroll", onViewportChange);
      }
      host.remove();
    },
  };
}

/**
 * SayDone iPhone — Entry point (shared by Orion WebExtension and Safari Userscript).
 * Zero network, zero telemetry, zero API keys.
 */

import { isBlockedUrl, requiresConfirmationElement } from "./safety.js";
import { parseCommand } from "./parser.js";
import {
  findClickableMatches,
  findFieldMatches,
  findSearchInput,
  fillElementSafely,
  clickElementSafely,
  extractReadableText,
} from "./dom.js";
import { createSayDoneUI } from "./ui.js";

const GUARD_KEY = "__saydoneIphoneMounted";

function stopSpeaking() {
  try {
    if (typeof window.speechSynthesis !== "undefined") {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

function speakText(text, onEnd) {
  if (typeof window.speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const hasCyrillic = /[а-яё]/i.test(text);
    utter.lang = hasCyrillic ? "ru-RU" : "en-US";
    utter.rate = 1.0;
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

function boot() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.top !== window.self) return; // top frame only
  if (window[GUARD_KEY]) return;
  window[GUARD_KEY] = true;

  let ui = null;
  let clearTimer = null;

  function scheduleIdleReset(ms = 2600) {
    if (clearTimer) clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      if (!ui) return;
      ui.setState("idle");
    }, ms);
  }

  function executeTap(item) {
    const el = item.el;
    const confirm = requiresConfirmationElement(el);
    if (confirm.required) {
      ui.followTarget(el, true);
      ui.askConfirm(
        `Подтвердите действие: «${item.title}»?`,
        () => {
          ui.setState("acting");
          const res = clickElementSafely(el);
          if (!res.ok) {
            ui.setState("idle");
            ui.setStatus("Заблокировано: защищённое поле");
            return;
          }
          ui.setState("done");
          ui.setStatus(`Нажато: ${item.title}`);
          scheduleIdleReset();
        },
        () => {
          ui.setStatus("Действие отменено");
        },
      );
      return;
    }

    ui.followTarget(el, false);
    ui.setState("acting");
    const res = clickElementSafely(el);
    if (!res.ok) {
      ui.setState("idle");
      ui.setStatus("Заблокировано: защищённое поле");
      return;
    }
    ui.setState("done");
    ui.setStatus(`Нажато: ${item.title}`);
    scheduleIdleReset();
  }

  function executeFill(item, text) {
    const el = item.el;
    ui.followTarget(el, false);
    ui.setState("acting");
    const res = fillElementSafely(el, text);
    if (!res.ok) {
      ui.clearTarget();
      ui.setState("idle");
      ui.setStatus("Заблокировано: пароль, код или карта");
      return;
    }
    ui.setState("done");
    ui.setStatus(`Введено в «${item.title}»`);
    scheduleIdleReset();
  }

  function handleCommand(rawText) {
    if (!ui) return;
    if (isBlockedUrl(window.location.href)) {
      unmount();
      return;
    }

    const cmd = parseCommand(rawText);

    if (cmd.type === "stop") {
      stopSpeaking();
      ui.clearTarget();
      ui.setState("idle");
      ui.setStatus("Остановлено");
      return;
    }

    if (cmd.type === "back") {
      ui.setState("acting");
      ui.setStatus("Назад…");
      window.history.back();
      return;
    }

    if (cmd.type === "scroll") {
      ui.setState("acting");
      const step = Math.round((window.innerHeight || 700) * 0.72);
      if (cmd.direction === "top") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        ui.setStatus("В начало страницы");
      } else if (cmd.direction === "bottom") {
        const maxY = Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0);
        window.scrollTo({ top: maxY, behavior: "smooth" });
        ui.setStatus("В конец страницы");
      } else if (cmd.direction === "up") {
        window.scrollBy({ top: -step, behavior: "smooth" });
        ui.setStatus("Прокрутка вверх");
      } else {
        window.scrollBy({ top: step, behavior: "smooth" });
        ui.setStatus("Прокрутка вниз");
      }
      ui.setState("done");
      scheduleIdleReset(1400);
      return;
    }

    if (cmd.type === "read") {
      const text = extractReadableText();
      if (!text) {
        ui.setState("idle");
        ui.setStatus("Нет текста для чтения");
        return;
      }
      ui.setState("acting");
      const ok = speakText(text, () => {
        if (ui) {
          ui.setState("idle");
          ui.setStatus("Чтение завершено");
        }
      });
      if (ok) {
        ui.setStatus("Читаю страницу… (скажите «стоп»)", true);
      } else {
        ui.setState("idle");
        ui.setStatus("Озвучка недоступна в этом браузере");
      }
      return;
    }

    if (cmd.type === "open") {
      if (isBlockedUrl(cmd.url)) {
        ui.setState("idle");
        ui.setStatus("SayDone отключён на банковских и платёжных сайтах");
        return;
      }
      ui.setState("acting");
      ui.setStatus(`Открываю ${cmd.url}`);
      window.location.assign(cmd.url);
      return;
    }

    if (cmd.type === "search") {
      const searchEl = findSearchInput();
      if (searchEl) {
        ui.followTarget(searchEl, false);
        const res = fillElementSafely(searchEl, cmd.query);
        if (res.ok) {
          ui.setState("done");
          ui.setStatus(`Введено в поиск: «${cmd.query}»`);
          scheduleIdleReset();
          return;
        }
      }
      ui.setState("acting");
      ui.setStatus(`Поиск: ${cmd.query}`);
      window.location.assign("https://www.google.com/search?q=" + encodeURIComponent(cmd.query));
      return;
    }

    if (cmd.type === "type") {
      const { matches, blockedMatch } = findFieldMatches(cmd.field);
      if (blockedMatch) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus("Заблокировано: SayDone не трогает пароли, коды и карты");
        return;
      }
      if (matches.length === 0) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus(`Поле «${cmd.field}» не найдено`);
        return;
      }
      if (matches.length === 1) {
        executeFill(matches[0], cmd.text);
        return;
      }
      ui.showChoices(matches, (picked) => executeFill(picked, cmd.text));
      return;
    }

    if (cmd.type === "tap") {
      const { matches, blockedMatch } = findClickableMatches(cmd.target);
      if (blockedMatch) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus("Заблокировано: защищённое поле");
        return;
      }
      if (matches.length === 0) {
        ui.clearTarget();
        ui.setState("idle");
        ui.setStatus(`Элемент «${cmd.target}» не найден`);
        return;
      }
      if (matches.length === 1) {
        executeTap(matches[0]);
        return;
      }
      ui.showChoices(matches, (picked) => executeTap(picked));
      return;
    }

    ui.setState("idle");
    ui.setStatus("Не понял команду. Попробуйте: вниз, нажми…, введи…");
  }

  function mount() {
    if (ui) return;
    if (isBlockedUrl(window.location.href)) return;
    const container = document.documentElement || document.body;
    if (!container) return;
    ui = createSayDoneUI({
      onCommand: handleCommand,
      onStop: stopSpeaking,
    });
    container.appendChild(ui.host);
  }

  function unmount() {
    stopSpeaking();
    if (clearTimer) clearTimeout(clearTimer);
    if (ui) {
      ui.destroy();
      ui = null;
    }
  }

  function syncForUrl() {
    if (isBlockedUrl(window.location.href)) {
      unmount();
    } else if (!ui) {
      mount();
    } else if (!ui.host.isConnected) {
      const container = document.documentElement || document.body;
      if (container) container.appendChild(ui.host);
    }
  }

  // SPA navigation hooks
  try {
    const origPush = window.history.pushState;
    const origReplace = window.history.replaceState;
    if (typeof origPush === "function") {
      window.history.pushState = function (...args) {
        const ret = origPush.apply(this, args);
        setTimeout(syncForUrl, 0);
        return ret;
      };
    }
    if (typeof origReplace === "function") {
      window.history.replaceState = function (...args) {
        const ret = origReplace.apply(this, args);
        setTimeout(syncForUrl, 0);
        return ret;
      };
    }
  } catch {
    // ignore if history is non-writable
  }

  window.addEventListener("popstate", syncForUrl);
  window.addEventListener("hashchange", syncForUrl);

  // Re-attach if an SPA replaces document.body/children
  if (typeof MutationObserver !== "undefined" && document.documentElement) {
    const mo = new MutationObserver(() => {
      if (ui && !ui.host.isConnected && !isBlockedUrl(window.location.href)) {
        document.documentElement.appendChild(ui.host);
      }
    });
    mo.observe(document.documentElement, { childList: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncForUrl, { once: true });
  } else {
    syncForUrl();
  }
}

boot();

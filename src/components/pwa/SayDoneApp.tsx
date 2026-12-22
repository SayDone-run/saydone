"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "./pwa.css";
import { OrbitSphere, type OrbitState } from "./OrbitSphere";
import type {
  Lang,
  MapProvider,
  ParsedAction,
  PwaSettings,
  SavedContact,
} from "@/lib/iphone-pwa/types";
import { getDefaultSettings, loadSettings, saveSettings } from "@/lib/iphone-pwa/storage";
import { parseCommand } from "@/lib/iphone-pwa/parser";
import { describeGeminiError, interpretWithGemini, FALLBACK_GEMINI_MODELS } from "@/lib/iphone-pwa/gemini";
import { clarifyQuestion, isIncompletePhrase, looksMultiStep } from "@/lib/iphone-pwa/normalize";
import { VoiceSession, type RecLike } from "@/lib/iphone-pwa/voice";
import { APP_VERSION } from "@/lib/iphone-pwa/version";
import { buildShortcutUrl } from "@/lib/iphone-pwa/links";

type TabId = "home" | "drive" | "shortcuts" | "settings";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  error?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type SpeechRecognitionCtor = new () => RecLike;

const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function speakShort(text: string, lang: Lang, enabled: boolean): void {
  if (!enabled || !text.trim() || typeof window === "undefined") return;
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === "ru" ? "ru-RU" : "en-US";
    u.rate = 1.04;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore speech synthesis errors on restricted platforms
  }
}

export function SayDoneApp() {
  const [settings, setSettings] = useState<PwaSettings>(() => getDefaultSettings());
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<TabId>("home");
  const [input, setInput] = useState("");
  const [actions, setActions] = useState<ParsedAction[]>([]);
  const setAction = (x: ParsedAction | null) => setActions(x ? [x] : []);
  const [clarify, setClarify] = useState("");
  const [voicePaused, setVoicePaused] = useState(false);
  const [orbitState, setOrbitState] = useState<OrbitState>("idle");
  const [statusText, setStatusText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [isStandalone, setIsStandalone] = useState(true);
  const [a2hsDismissed, setA2hsDismissed] = useState(false);
  const [swReady, setSwReady] = useState(false);

  // Add-contact draft form in Settings
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newTelegram, setNewTelegram] = useState("");

  const voiceRef = useRef<VoiceSession | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const lang = settings.lang;

  // Hydrate settings, detect standalone mode, detect speech recognition, register SW
  useEffect(() => {
    const loaded = loadSettings();
    setSettings(loaded);
    setHydrated(true);

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standalone);
    setSpeechAvailable(Boolean(getSpeechCtor()));

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("./sw.js", { scope: "./", updateViaCache: "none" })
        .then((reg) => {
          setSwReady(true);
          reg.update().catch(() => undefined);
        })
        .catch(() => setSwReady(false));
    }

    // Allow ?tab=drive deep-link (e.g. from Shortcuts or home screen)
    const params = new URLSearchParams(window.location.search);
    const qTab = params.get("tab");
    if (qTab === "drive" || qTab === "shortcuts" || qTab === "settings") {
      setTab(qTab);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveSettings(settings);
  }, [settings, hydrated]);

  const updateSettings = (patch: Partial<PwaSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return undefined;
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  // Release the microphone when the app is hidden or closed
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") voiceRef.current?.hide();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      voiceRef.current?.stop(false);
    };
  }, []);

  // Grow the command field with the text
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 168) + "px";
  }, [input, tab]);

  const finishWith = (list: ParsedAction[]) => {
    setActions(list);
    const first = list[0];
    if (list.some((x) => x.kind === "blocked")) {
      setOrbitState("blocked");
      setStatusText(lang === "ru" ? "Заблокировано" : "Blocked");
    } else if (list.some((x) => x.needsConfirmation)) {
      setOrbitState("confirm");
      setStatusText(lang === "ru" ? "Нужно подтверждение" : "Confirmation needed");
    } else if (first.kind === "unknown" || first.kind === "unsupported") {
      setOrbitState("idle");
      setStatusText(first.title);
    } else {
      setOrbitState("ready");
      setStatusText(list.length > 1 ? (lang === "ru" ? "Шагов: " + list.length : list.length + " steps") : first.title);
    }
    const spoken = list.length > 1
      ? (lang === "ru" ? "Готово, шагов: " + list.length + ". Нажимай по очереди." : list.length + " steps ready. Tap them in order.")
      : first.spoken;
    if (spoken) speakShort(spoken, lang, settings.speakReplies);
  };

  const askToContinue = (q: string) => {
    setActions([]);
    setClarify(q);
    setOrbitState("idle");
    setStatusText(q);
    speakShort(q, lang, settings.speakReplies);
  };

  const runCommand = async (raw: string, switchToHome = false) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (switchToHome) setTab("home");
    setClarify("");
    setVoicePaused(false);

    const ctx = { settings, callbackUrl };
    const local = parseCommand(trimmed, ctx);
    if (local.kind === "blocked") {
      finishWith([local]);
      return;
    }
    if (isIncompletePhrase(trimmed)) {
      askToContinue(clarifyQuestion(trimmed, lang));
      return;
    }

    const geminiOn = settings.geminiEnabled && settings.geminiKey.trim().length > 0;
    const wantGemini = geminiOn && (local.kind === "unknown" || looksMultiStep(trimmed));
    if (!wantGemini) {
      if (local.kind === "unknown") {
        finishWith([{
          ...local,
          summary: lang === "ru"
            ? "Попробуй: «поехали домой», «найди заправку», «таймер на 10 минут». Для свободных фраз включи свой ключ Gemini в Настройках."
            : "Try: \"drive home\", \"find fuel\", \"timer for 10 minutes\". For free-form phrases, enable your Gemini key in Settings.",
        }]);
      } else {
        finishWith([local]);
      }
      return;
    }

    setOrbitState("thinking");
    setStatusText(lang === "ru" ? "Думаю" : "Thinking");
    const res = await interpretWithGemini(trimmed, settings.geminiKey, settings.geminiModel, ctx, { lang });
    if (res.ok) {
      if (res.actions.length) finishWith(res.actions);
      else askToContinue(res.clarify || clarifyQuestion(trimmed, lang));
      return;
    }
    finishWith([local.kind !== "unknown" ? local : describeGeminiError(res.error, lang)]);
  };

  const startVoice = () => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setSpeechAvailable(false);
      inputRef.current?.focus();
      return;
    }
    if (voiceRef.current?.isActive) {
      voiceRef.current.stop(true);
      return;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    const base = clarify || voicePaused ? input.trim() : "";
    if (!base) setInput("");
    setActions([]);
    const session = new VoiceSession({
      create: () => new Ctor(),
      lang: lang === "ru" ? "ru-RU" : "en-US",
      initialText: base,
      isIncomplete: isIncompletePhrase,
      isSpeaking: () => typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.speaking,
      onText: (t) => setInput(t),
      onState: (st) => {
        setIsListening(st === "listening");
        if (st === "listening") {
          setVoicePaused(false);
          setOrbitState("listening");
          setStatusText(lang === "ru" ? "Слушаю" : "Listening");
        }
      },
      onSubmit: (t) => {
        setInput(t);
        void runCommand(t);
      },
      onIncomplete: (t) => {
        setInput(t);
        void runCommand(t);
      },
      onNeedTap: (t) => {
        setInput(t);
        setVoicePaused(Boolean(t));
        setOrbitState("idle");
        setStatusText(t
          ? (lang === "ru" ? "Пауза. Нажми «Продолжить» или «Выполнить»" : "Paused. Tap Continue or Run")
          : (lang === "ru" ? "Готов к команде" : "Ready"));
      },
      onError: (code) => {
        setOrbitState("idle");
        if (code === "not-allowed" || code === "service-not-allowed") {
          setStatusText(lang === "ru" ? "Нет доступа к микрофону. Разреши его в Настройках iPhone или диктуй с клавиатуры" : "No microphone access. Allow it in iPhone Settings or use keyboard dictation");
        } else {
          setStatusText(lang === "ru" ? "Микрофон занят. Попробуй ещё раз" : "Microphone busy. Try again");
        }
      },
    });
    voiceRef.current = session;
    setClarify("");
    session.start();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runCommand(input);
  };

  const addContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const item: SavedContact = {
      id: String(Date.now()),
      name: newName.trim(),
      phone: newPhone.trim() || undefined,
      whatsapp: newPhone.trim() || undefined,
      email: newEmail.trim() || undefined,
      telegram: newTelegram.trim().replace(/^@/, "") || undefined,
    };
    updateSettings({ contacts: [...settings.contacts, item] });
    setNewName("");
    setNewPhone("");
    setNewEmail("");
    setNewTelegram("");
  };

  const removeContact = (id: string) => {
    updateSettings({ contacts: settings.contacts.filter((c) => c.id !== id) });
  };

  const defaultStatus =
    lang === "ru"
      ? isListening
        ? "Слушаю"
        : "Готов к команде"
      : isListening
        ? "Listening"
        : "Ready";

  const quickExamples =
    lang === "ru"
      ? [
          { label: "Поехали домой", cmd: "Поехали домой" },
          { label: "На работу", cmd: "Маршрут на работу" },
          { label: "Заправка рядом", cmd: "Найди заправку рядом" },
          { label: "Еда рядом", cmd: "Найди еду рядом" },
          { label: "Таймер 10 мин", cmd: "Таймер на 10 минут" },
          { label: "Фонарик", cmd: "Включи фонарик" },
        ]
      : [
          { label: "Drive home", cmd: "Drive home" },
          { label: "Route to work", cmd: "Directions to work" },
          { label: "Fuel nearby", cmd: "Find fuel nearby" },
          { label: "Food nearby", cmd: "Find food nearby" },
          { label: "Timer 10 min", cmd: "Timer for 10 minutes" },
          { label: "Flashlight", cmd: "Turn on flashlight" },
        ];

  const driveRoute = (cmd: string) => {
    const parsed = parseCommand(cmd, { settings, callbackUrl });
    setAction(parsed);
    if (parsed.spoken) speakShort(parsed.spoken, lang, settings.speakReplies);
    if (parsed.primaryUrl && !parsed.needsConfirmation) {
      window.location.href = parsed.primaryUrl;
    } else {
      setTab("home");
    }
  };

  const testShortcutUrl = buildShortcutUrl({
    shortcutName: "SayDone",
    payload: "battery|",
    callbackUrl: settings.useShortcutCallback ? callbackUrl : undefined,
  });

  const carplayShortcutUrl = buildShortcutUrl({
    shortcutName: "SayDone Drive",
    payload: "",
  });

  return (
    <div className="sd-pwa-root" data-sw-ready={swReady ? "true" : "false"}>
      {/* Header */}
      <header className="sd-pwa-header">
        <div className="sd-pwa-brand">
          <img
            src={`${BASE_PATH}/assets/logo-dot-orbit-mark.png`}
            alt="SayDone"
            className="sd-pwa-brand-logo"
            width={26}
            height={26}
          />
          <span className="sd-pwa-brand-name">SayDone</span>
        </div>
        <div className="sd-pwa-header-actions">
          <button
            type="button"
            className="sd-pwa-text-btn"
            onClick={() => updateSettings({ lang: lang === "ru" ? "en" : "ru" })}
            aria-label="Switch language"
          >
            {lang === "ru" ? "EN" : "RU"}
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="sd-pwa-main">
        {/* Normal Safari Add-to-Home-Screen guide */}
        {!isStandalone && !a2hsDismissed && tab === "home" && (
          <section className="sd-pwa-a2hs" aria-label="Install to Home Screen">
            <div className="sd-pwa-a2hs-top">
              <span className="sd-pwa-a2hs-title">
                {lang === "ru" ? "Добавь SayDone на экран «Домой»" : "Add SayDone to Home Screen"}
              </span>
              <button
                type="button"
                className="sd-pwa-a2hs-close"
                onClick={() => setA2hsDismissed(true)}
                aria-label={lang === "ru" ? "Скрыть" : "Dismiss"}
              >
                ×
              </button>
            </div>
            <p className="sd-pwa-a2hs-body">
              {lang === "ru"
                ? "В Safari нажми «Поделиться» (квадрат со стрелкой вверх) → «На экран „Домой“» → «Добавить». Откроется как отдельное приложение без панели браузера."
                : "In Safari tap Share (square with up arrow) → Add to Home Screen → Add. Opens full-screen like a native app."}
            </p>
          </section>
        )}

        {/* TAB 1: HOME */}
        {tab === "home" && (
          <>
            <section className="sd-pwa-stage">
              <OrbitSphere size={72} state={orbitState} />
              <div className="sd-pwa-status" role="status" aria-live="polite">
                {statusText || defaultStatus}
              </div>
              {!speechAvailable && (
                <p className="sd-pwa-status-sub">
                  {lang === "ru"
                    ? "Нажми на поле ниже и используй микрофон диктовки на клавиатуре iPhone."
                    : "Tap the field below and use the dictation mic on your iPhone keyboard."}
                </p>
              )}
            </section>

            <form className="sd-pwa-form" onSubmit={handleSubmit}>
              {speechAvailable && (
                <button
                  type="button"
                  className={`sd-pwa-voice-btn${isListening ? " is-listening" : ""}`}
                  onClick={startVoice}
                >
                  {isListening
                    ? lang === "ru"
                      ? "Готово"
                      : "Done"
                    : voicePaused || clarify
                      ? lang === "ru"
                        ? "Продолжить говорить"
                        : "Continue speaking"
                      : lang === "ru"
                        ? "Сказать команду"
                        : "Speak a command"}
                </button>
              )}
              {speechAvailable && isListening && (
                <button type="button" className="sd-pwa-btn-secondary" onClick={() => voiceRef.current?.stop(false)}>
                  {lang === "ru" ? "Отменить" : "Cancel"}
                </button>
              )}

              <div className="sd-pwa-input-row">
                <textarea
                  ref={inputRef}
                  className="sd-pwa-input sd-pwa-textarea"
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void runCommand(input);
                    }
                  }}
                  placeholder={
                    lang === "ru"
                      ? "Поехали домой, найди аптеку, позвони…"
                      : "Drive home, find a pharmacy, call…"
                  }
                  enterKeyHint="go"
                  autoComplete="off"
                  aria-label={lang === "ru" ? "Команда" : "Command"}
                />
                <button type="submit" className="sd-pwa-btn-primary">
                  {lang === "ru" ? "Выполнить" : "Run"}
                </button>
              </div>
            </form>

            {clarify && (
              <section className="sd-pwa-card" aria-live="polite">
                <h2 className="sd-pwa-card-title">{clarify}</h2>
                <p className="sd-pwa-card-body">
                  {lang === "ru"
                    ? "Договори голосом, я продолжу фразу. Или допиши в поле и нажми «Выполнить»."
                    : "Keep speaking and I will continue the phrase, or finish typing and tap Run."}
                </p>
              </section>
            )}

            {actions.map((action, idx) => (
              <section key={idx + action.title} className="sd-pwa-card" aria-live="polite">
                {actions.length > 1 && (
                  <span className="sd-pwa-step">
                    {lang === "ru" ? "Шаг " + (idx + 1) + " из " + actions.length : "Step " + (idx + 1) + " of " + actions.length}
                  </span>
                )}
                <h2 className="sd-pwa-card-title">{action.title}</h2>
                <p className="sd-pwa-card-body">{action.summary}</p>
                <div className="sd-pwa-card-actions">
                  {action.links && action.links.length > 0 && (
                    <>
                      <a href={action.links[0].url} className="sd-pwa-btn-primary" rel="noopener noreferrer">
                        {action.needsConfirmation && action.confirmLabel ? action.confirmLabel : action.links[0].label}
                      </a>
                      {action.links.length > 1 && (
                        <div className="sd-pwa-card-alt-row">
                          {action.links.slice(1).map((lnk) => (
                            <a key={lnk.url} href={lnk.url} className="sd-pwa-btn-secondary" rel="noopener noreferrer">
                              {lnk.label}
                            </a>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  {action.needsShortcut && (
                    <button type="button" className="sd-pwa-btn-secondary" onClick={() => setTab("shortcuts")}>
                      {lang === "ru" ? "Как добавить Команду «SayDone» (1 раз) →" : "How to add the SayDone Shortcut (once) →"}
                    </button>
                  )}
                  {(action.kind === "needs_place" || action.kind === "needs_contact" || action.meta?.error === "bad_key") && (
                    <button type="button" className="sd-pwa-btn-secondary" onClick={() => setTab("settings")}>
                      {lang === "ru" ? "Открыть Настройки →" : "Open Settings →"}
                    </button>
                  )}
                </div>
              </section>
            ))}

            {/* Quick commands */}
            <section>
              <div className="sd-pwa-section-label">
                {lang === "ru" ? "Быстрые команды" : "Quick commands"}
              </div>
              <div className="sd-pwa-quick-grid">
                {quickExamples.map((q) => (
                  <button
                    key={q.cmd}
                    type="button"
                    className="sd-pwa-quick-btn"
                    onClick={() => {
                      setInput(q.cmd);
                      void runCommand(q.cmd);
                    }}
                  >
                    <span>{q.label}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {/* TAB 2: DRIVE MODE */}
        {tab === "drive" && (
          <>
            <div className="sd-pwa-drive-bar">
              <div className="sd-pwa-provider-row" role="tablist" aria-label="Map app">
                {(["apple", "google", "waze"] as MapProvider[]).map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    role="tab"
                    aria-selected={settings.defaultMap === prov}
                    className={`sd-pwa-provider-tab${settings.defaultMap === prov ? " is-active" : ""}`}
                    onClick={() => updateSettings({ defaultMap: prov })}
                  >
                    {prov === "apple" ? "Apple Maps" : prov === "google" ? "Google Maps" : "Waze"}
                  </button>
                ))}
              </div>
              <OrbitSphere size={44} state={orbitState} />
            </div>

            <div className="sd-pwa-drive-grid">
              <button
                type="button"
                className="sd-pwa-drive-tile is-primary"
                onClick={() => driveRoute(lang === "ru" ? "Поехали домой" : "Drive home")}
              >
                <span>{lang === "ru" ? "Домой" : "Home"}</span>
                <span className="sd-pwa-drive-tile-sub">
                  {settings.places.home
                    ? settings.places.home.slice(0, 26)
                    : lang === "ru"
                      ? "Укажи в Настройках"
                      : "Set in Settings"}
                </span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile is-primary"
                onClick={() => driveRoute(lang === "ru" ? "Маршрут на работу" : "Directions to work")}
              >
                <span>{lang === "ru" ? "Работа" : "Work"}</span>
                <span className="sd-pwa-drive-tile-sub">
                  {settings.places.work
                    ? settings.places.work.slice(0, 26)
                    : lang === "ru"
                      ? "Укажи в Настройках"
                      : "Set in Settings"}
                </span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile"
                onClick={() => driveRoute(lang === "ru" ? "Найди заправку рядом" : "Find fuel nearby")}
              >
                <span>{lang === "ru" ? "Заправка" : "Fuel"}</span>
                <span className="sd-pwa-drive-tile-sub">{lang === "ru" ? "Рядом" : "Nearby"}</span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile"
                onClick={() => driveRoute(lang === "ru" ? "Найди парковку рядом" : "Find parking nearby")}
              >
                <span>{lang === "ru" ? "Парковка" : "Parking"}</span>
                <span className="sd-pwa-drive-tile-sub">{lang === "ru" ? "Рядом" : "Nearby"}</span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile"
                onClick={() => driveRoute(lang === "ru" ? "Найди еду рядом" : "Find food nearby")}
              >
                <span>{lang === "ru" ? "Еда" : "Food"}</span>
                <span className="sd-pwa-drive-tile-sub">{lang === "ru" ? "Рядом" : "Nearby"}</span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile"
                onClick={() => driveRoute(lang === "ru" ? "Найди аптеку рядом" : "Find pharmacy nearby")}
              >
                <span>{lang === "ru" ? "Аптека" : "Pharmacy"}</span>
                <span className="sd-pwa-drive-tile-sub">{lang === "ru" ? "Рядом" : "Nearby"}</span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile"
                onClick={() => driveRoute(lang === "ru" ? "Включи музыку" : "Play music")}
              >
                <span>{lang === "ru" ? "Музыка" : "Music"}</span>
                <span className="sd-pwa-drive-tile-sub">Play / Pause</span>
              </button>

              <button
                type="button"
                className="sd-pwa-drive-tile"
                onClick={() => driveRoute(lang === "ru" ? "Следующий трек" : "Next track")}
              >
                <span>{lang === "ru" ? "След. трек" : "Next track"}</span>
                <span className="sd-pwa-drive-tile-sub">{lang === "ru" ? "Через Команду" : "Via Shortcut"}</span>
              </button>

              <a href={carplayShortcutUrl} className="sd-pwa-drive-tile sd-pwa-drive-wide">
                <div>
                  <div>{lang === "ru" ? "CarPlay: маршрут голосом" : "CarPlay: voice route"}</div>
                  <div className="sd-pwa-drive-tile-sub">
                    {lang === "ru"
                      ? "Скажи Siri «SayDone Drive» за рулём"
                      : 'Say "Siri, SayDone Drive" in your car'}
                  </div>
                </div>
              </a>
            </div>

            {speechAvailable ? (
              <button
                type="button"
                className={`sd-pwa-voice-btn${isListening ? " is-listening" : ""}`}
                onClick={() => {
                  setTab("home");
                  startVoice();
                }}
              >
                {lang === "ru" ? "Сказать другой адрес" : "Speak another destination"}
              </button>
            ) : (
              <button
                type="button"
                className="sd-pwa-btn-secondary"
                onClick={() => setTab("home")}
              >
                {lang === "ru" ? "Ввести или продиктовать адрес →" : "Type or dictate an address →"}
              </button>
            )}
          </>
        )}

        {/* TAB 3: SHORTCUTS & CARPLAY */}
        {tab === "shortcuts" && (
          <>
            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">
                {lang === "ru"
                  ? "Одна универсальная Команда «SayDone» (на 2 минуты)"
                  : 'One universal "SayDone" Shortcut (2 minutes)'}
              </h2>
              <p className="sd-pwa-card-body">
                {lang === "ru"
                  ? "iOS разрешает импорт файлов .shortcut только с подписью Apple. Чтобы ничего не доверять сторонним серверам, создай одну короткую команду в приложении «Команды» на iPhone — после этого SayDone сможет включать фонарик, таймер, будильник, музыку, напоминания, календарь, заметки, «Дом», Фокус, громкость, яркость и батарею."
                  : "iOS only imports Apple-signed .shortcut files. Creating one short shortcut directly in Apple's Shortcuts app keeps everything local and unlocks flashlight, timer, alarm, music, reminders, calendar, notes, Home scenes, Focus, volume, brightness, and battery."}
              </p>
              <ol className="sd-pwa-steps">
                <li>
                  {lang === "ru" ? (
                    <>Открой приложение <strong>Команды</strong> → нажми <strong>+</strong> → назови команду точно <strong>SayDone</strong>.</>
                  ) : (
                    <>Open Apple <strong>Shortcuts</strong> → tap <strong>+</strong> → name it exactly <strong>SayDone</strong>.</>
                  )}
                </li>
                <li>
                  {lang === "ru" ? (
                    <>Добавь действие <strong>Разделить текст</strong> (Split Text): текст = <strong>Входные данные быстрой команды</strong>, разделитель = <strong>Свой</strong> → введи <strong>|</strong>.</>
                  ) : (
                    <>Add <strong>Split Text</strong>: text = <strong>Shortcut Input</strong>, separator = <strong>Custom</strong> → enter <strong>|</strong>.</>
                  )}
                </li>
                <li>
                  {lang === "ru" ? (
                    <>Добавь <strong>Получить объект из списка</strong> (Get Item from List): <strong>Первый объект</strong> → это имя действия (например, timer, alarm, flashlight, music, reminder, calendar, note, home, battery, focus, volume, brightness).</>
                  ) : (
                    <>Add <strong>Get Item from List</strong>: <strong>First Item</strong> → this is the action name (timer, alarm, flashlight, music, reminder, calendar, note, home, battery, focus, volume, brightness).</>
                  )}
                </li>
                <li>
                  {lang === "ru" ? (
                    <>Добавь <strong>Получить объект из списка</strong>: <strong>Объект с индексом 2</strong> из разделённого текста → это аргумент (минуты, время, текст, сцена или проценты).</>
                  ) : (
                    <>Add <strong>Get Item from List</strong>: <strong>Item At Index 2</strong> from the split text → this is the argument (minutes, time, text, scene, or percent).</>
                  )}
                </li>
                <li>
                  {lang === "ru" ? (
                    <>Добавь блоки <strong>Если</strong> (If) для нужных тебе функций: например, если действие равно <strong>flashlight</strong> → <strong>Настроить фонарик</strong>; <strong>timer</strong> → <strong>Запустить таймер</strong>; <strong>alarm</strong> → <strong>Добавить будильник</strong>; <strong>music</strong> → <strong>Воспроизвести/приостановить</strong>; <strong>reminder</strong> → <strong>Добавить напоминание</strong>; <strong>calendar</strong> → <strong>Добавить новое событие</strong>; <strong>note</strong> → <strong>Создать заметку</strong>; <strong>home</strong> → <strong>Управлять домом</strong>; <strong>battery</strong> → <strong>Получить уровень заряда</strong> + <strong>Произнести текст</strong>; <strong>focus</strong> → <strong>Настроить Фокусирование</strong>; <strong>volume</strong> → <strong>Установить громкость</strong>; <strong>brightness</strong> → <strong>Установить яркость</strong>.</>
                  ) : (
                    <>Add <strong>If</strong> blocks for the functions you want: <strong>flashlight</strong> → Set Flashlight; <strong>timer</strong> → Start Timer; <strong>alarm</strong> → Add Alarm; <strong>music</strong> → Play/Pause; <strong>reminder</strong> → Add New Reminder; <strong>calendar</strong> → Add New Event; <strong>note</strong> → Create Note; <strong>home</strong> → Control Home; <strong>battery</strong> → Get Battery Level + Speak Text; <strong>focus</strong> → Set Focus; <strong>volume</strong> → Set Volume; <strong>brightness</strong> → Set Brightness.</>
                  )}
                </li>
              </ol>
              <a href={testShortcutUrl} className="sd-pwa-btn-primary">
                {lang === "ru" ? "Проверить Команду «SayDone» (батарея)" : 'Test "SayDone" Shortcut (battery)'}
              </a>
            </section>

            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">
                {lang === "ru" ? "CarPlay через Siri (3 действия)" : "CarPlay via Siri (3 actions)"}
              </h2>
              <p className="sd-pwa-card-body">
                {lang === "ru"
                  ? "Своей иконки на экране CarPlay у веб-приложений нет (Apple выдаёт CarPlay-доступ только нативным приложениям с платным аккаунтом разработчика). Рабочий путь в машине — короткая команда для Siri:"
                  : "Web apps cannot place an icon on the CarPlay screen (Apple restricts CarPlay to native apps with a paid developer entitlement). The working route in a car is a 3-step Siri shortcut:"}
              </p>
              <ol className="sd-pwa-steps">
                <li>
                  {lang === "ru" ? (
                    <>В <strong>Командах</strong> создай команду с названием <strong>SayDone Drive</strong> (или «Поехали»).</>
                  ) : (
                    <>In <strong>Shortcuts</strong>, create a shortcut named <strong>SayDone Drive</strong>.</>
                  )}
                </li>
                <li>
                  {lang === "ru" ? (
                    <>Добавь <strong>Диктовать текст</strong> (Dictate Text) → язык Русский, остановка «После паузы».</>
                  ) : (
                    <>Add <strong>Dictate Text</strong> → stop listening After Pause.</>
                  )}
                </li>
                <li>
                  {lang === "ru" ? (
                    <>Добавь <strong>Показать маршруты</strong> (Show Directions): пункт назначения = <strong>Продиктованный текст</strong>, приложение = <strong>Карты</strong>, <strong>Google Maps</strong> или <strong>Waze</strong>.</>
                  ) : (
                    <>Add <strong>Show Directions</strong>: destination = <strong>Dictated Text</strong>, app = <strong>Maps</strong>, <strong>Google Maps</strong>, or <strong>Waze</strong>.</>
                  )}
                </li>
              </ol>
              <p className="sd-pwa-help">
                {lang === "ru"
                  ? "При заблокированном iPhone Siri запускает Команды, если включено «Siri с блокировкой экрана», но открытие сторонних карт (Google Maps/Waze) или подтверждение маршрута может потребовать разблокировки — это зависит от версии iOS и машины."
                  : "When iPhone is locked, Siri can run Shortcuts if Allow Siri When Locked is enabled, though opening third-party map apps or confirming a route may require unlocking depending on iOS and head unit."}
              </p>
            </section>

            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">
                {lang === "ru" ? "Честные ограничения iOS" : "Honest iOS limits"}
              </h2>
              <p className="sd-pwa-card-body">
                {lang === "ru"
                  ? "SayDone не может нажимать кнопки внутри других приложений (например, кнопку «Начать» в картах), читать чужие экраны, слушать микрофон в фоне при закрытом приложении и не работает с банками, криптокошельками, паролями и кодами 2FA."
                  : "SayDone cannot tap buttons inside other apps (such as Start inside Maps), read other screens, or listen in the background when closed, and never handles banking, wallets, passwords, or 2FA codes."}
              </p>
            </section>
          </>
        )}

        {/* TAB 4: SETTINGS */}
        {tab === "settings" && (
          <>
            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">
                {lang === "ru" ? "Карты и адреса" : "Maps & saved places"}
              </h2>
              <p className="sd-pwa-help">
                {lang === "ru"
                  ? "Адреса и контакты хранятся только на этом iPhone в памяти браузера."
                  : "Addresses and contacts are stored only on this iPhone in local browser storage."}
              </p>

              <div className="sd-pwa-field">
                <span className="sd-pwa-label">
                  {lang === "ru" ? "Карты по умолчанию" : "Default map app"}
                </span>
                <div className="sd-pwa-provider-row">
                  {(["apple", "google", "waze"] as MapProvider[]).map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      className={`sd-pwa-provider-tab${settings.defaultMap === prov ? " is-active" : ""}`}
                      onClick={() => updateSettings({ defaultMap: prov })}
                    >
                      {prov === "apple" ? "Apple Maps" : prov === "google" ? "Google Maps" : "Waze"}
                    </button>
                  ))}
                </div>
              </div>

              <label className="sd-pwa-field">
                <span className="sd-pwa-label">{lang === "ru" ? "Адрес «Дом»" : "Home address"}</span>
                <input
                  type="text"
                  className="sd-pwa-input"
                  value={settings.places.home}
                  onChange={(e) =>
                    updateSettings({ places: { ...settings.places, home: e.target.value } })
                  }
                  placeholder={lang === "ru" ? "Улица, дом, город" : "Street, city"}
                />
              </label>

              <label className="sd-pwa-field">
                <span className="sd-pwa-label">{lang === "ru" ? "Адрес «Работа»" : "Work address"}</span>
                <input
                  type="text"
                  className="sd-pwa-input"
                  value={settings.places.work}
                  onChange={(e) =>
                    updateSettings({ places: { ...settings.places, work: e.target.value } })
                  }
                  placeholder={lang === "ru" ? "Улица, дом, город" : "Street, city"}
                />
              </label>
            </section>

            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">
                {lang === "ru" ? "Избранные контакты" : "Favourite contacts"}
              </h2>
              <form className="sd-pwa-form" onSubmit={addContact}>
                <input
                  type="text"
                  className="sd-pwa-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={lang === "ru" ? "Имя (например, Мама)" : "Name (e.g. Mom)"}
                />
                <input
                  type="tel"
                  className="sd-pwa-input"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder={lang === "ru" ? "Телефон / WhatsApp (+371…)" : "Phone / WhatsApp (+371…)"}
                />
                <input
                  type="email"
                  className="sd-pwa-input"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email (optional)"
                />
                <input
                  type="text"
                  className="sd-pwa-input"
                  value={newTelegram}
                  onChange={(e) => setNewTelegram(e.target.value)}
                  placeholder="Telegram @username (optional)"
                />
                <button type="submit" className="sd-pwa-btn-secondary">
                  {lang === "ru" ? "Добавить контакт" : "Add contact"}
                </button>
              </form>

              {settings.contacts.length > 0 && (
                <div className="sd-pwa-list">
                  {settings.contacts.map((c) => (
                    <div key={c.id} className="sd-pwa-list-row">
                      <div>
                        <div className="sd-pwa-label">{c.name}</div>
                        <div className="sd-pwa-help">
                          {[c.phone, c.email, c.telegram ? `@${c.telegram}` : ""].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="sd-pwa-btn-secondary"
                        onClick={() => removeContact(c.id)}
                      >
                        {lang === "ru" ? "Удалить" : "Remove"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">{lang === "ru" ? "Голос и Команды" : "Voice & Shortcuts"}</h2>

              <label className="sd-pwa-toggle-row">
                <span className="sd-pwa-label">
                  {lang === "ru" ? "Озвучивать короткие ответы" : "Speak short replies"}
                </span>
                <input
                  type="checkbox"
                  checked={settings.speakReplies}
                  onChange={(e) => updateSettings({ speakReplies: e.target.checked })}
                />
              </label>

              <label className="sd-pwa-toggle-row">
                <span className="sd-pwa-label">
                  {lang === "ru"
                    ? "Возврат через x-callback-url (для Safari)"
                    : "Return via x-callback-url (for Safari)"}
                </span>
                <input
                  type="checkbox"
                  checked={settings.useShortcutCallback}
                  onChange={(e) => updateSettings({ useShortcutCallback: e.target.checked })}
                />
              </label>
            </section>

            <section className="sd-pwa-card">
              <h2 className="sd-pwa-card-title">
                {lang === "ru" ? "ИИ-модель Gemini (по желанию)" : "Optional Gemini model"}
              </h2>
              <p className="sd-pwa-help">
                {lang === "ru"
                  ? "По умолчанию выключено: SayDone работает полностью локально без ключей и аналитики. Если хочешь понимать более свободные фразы, можешь ввести свой ключ Google Gemini — он хранится только на этом iPhone и отправляется напрямую в Google, только когда фраза сложная или SayDone не понял её сам."
                  : "Off by default: SayDone works locally with no keys or analytics. If you want freer phrasing, enter your own Google Gemini key — stored only on this iPhone and sent directly to Google only when a phrase is complex or SayDone could not match it itself."}
              </p>

              <label className="sd-pwa-toggle-row">
                <span className="sd-pwa-label">
                  {lang === "ru" ? "Включить свой ключ Gemini" : "Enable my Gemini key"}
                </span>
                <input
                  type="checkbox"
                  checked={settings.geminiEnabled}
                  disabled={!settings.geminiKey.trim()}
                  onChange={(e) => updateSettings({ geminiEnabled: e.target.checked })}
                />
              </label>

              <label className="sd-pwa-field">
                <span className="sd-pwa-label">Gemini API key</span>
                <input
                  type="password"
                  className="sd-pwa-input"
                  value={settings.geminiKey}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateSettings({
                      geminiKey: val,
                      geminiEnabled: val.trim() ? settings.geminiEnabled : false,
                    });
                  }}
                  placeholder="AIza…"
                  autoComplete="off"
                />
              </label>

              <label className="sd-pwa-field">
                <span className="sd-pwa-label">{lang === "ru" ? "Модель" : "Model"}</span>
                <select
                  className="sd-pwa-input"
                  value={settings.geminiModel}
                  onChange={(e) => updateSettings({ geminiModel: e.target.value })}
                >
                  {FALLBACK_GEMINI_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m === "gemini-3.1-flash-lite" ? (lang === "ru" ? "Gemini 3.1 Flash-Lite (быстрая)" : "Gemini 3.1 Flash-Lite (fast)") : (lang === "ru" ? "Gemini 4 Hydrogen (запасная)" : "Gemini 4 Hydrogen (backup)")}
                    </option>
                  ))}
                </select>
              </label>

              {settings.geminiKey && (
                <button
                  type="button"
                  className="sd-pwa-btn-secondary"
                  onClick={() => updateSettings({ geminiKey: "", geminiEnabled: false })}
                >
                  {lang === "ru" ? "Удалить ключ с устройства" : "Clear key from device"}
                </button>
              )}
            </section>

            <p className="sd-pwa-help sd-pwa-version" data-testid="app-version">
              {lang === "ru" ? "Версия " : "Version "}
              {APP_VERSION}
            </p>
          </>
        )}
      </main>

      {/* Bottom navigation */}
      <nav className="sd-pwa-nav" aria-label="Primary">
        <button
          type="button"
          className={`sd-pwa-nav-btn${tab === "home" ? " is-active" : ""}`}
          onClick={() => setTab("home")}
        >
          SayDone
        </button>
        <button
          type="button"
          className={`sd-pwa-nav-btn${tab === "drive" ? " is-active" : ""}`}
          onClick={() => setTab("drive")}
        >
          {lang === "ru" ? "За рулём" : "Drive"}
        </button>
        <button
          type="button"
          className={`sd-pwa-nav-btn${tab === "shortcuts" ? " is-active" : ""}`}
          onClick={() => setTab("shortcuts")}
        >
          {lang === "ru" ? "Команды" : "Shortcuts"}
        </button>
        <button
          type="button"
          className={`sd-pwa-nav-btn${tab === "settings" ? " is-active" : ""}`}
          onClick={() => setTab("settings")}
        >
          {lang === "ru" ? "Настройки" : "Settings"}
        </button>
      </nav>
    </div>
  );
}

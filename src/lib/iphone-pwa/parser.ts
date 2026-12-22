/**
 * SayDone iPhone PWA — Local bilingual (RU + EN) rule-based command parser.
 * Zero network, zero telemetry, safety-gated before any link is generated.
 */
import type {
  Lang,
  MapProvider,
  ParsedAction,
  PwaSettings,
  SavedContact,
  TravelMode,
} from "./types.ts";
import { checkCommandSafety, isBlockedUrl } from "./safety.ts";
import { stripFillers } from "./normalize.ts";
import {
  buildAppleMusicSearchUrl,
  buildMailtoUrl,
  buildMapRouteLinks,
  buildMapSearchLinks,
  buildShortcutUrl,
  buildSmsUrl,
  buildSpotifySearchUrl,
  buildTelegramUrl,
  buildTelUrl,
  buildWebSearchUrl,
  buildWhatsAppUrl,
  buildYouTubeSearchUrl,
  COMMON_APP_LINKS,
  sanitizePhone,
} from "./links.ts";

export interface ParseContext {
  settings: Pick<
    PwaSettings,
    "lang" | "defaultMap" | "places" | "contacts" | "useShortcutCallback"
  >;
  callbackUrl?: string;
}

function normalize(raw: string): string {
  return String(raw || "")
    .replace(/[«»„“"'\u2018\u2019]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripPunct(s: string): string {
  return s.replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, "").trim();
}

function detectLanguage(text: string, fallback: Lang): Lang {
  if (/[а-яё]/i.test(text)) return "ru";
  if (/[a-z]/i.test(text)) return "en";
  return fallback;
}

function findContact(query: string, contacts: SavedContact[]): SavedContact | undefined {
  const q = stripPunct(query).toLowerCase();
  if (!q) return undefined;
  // Exact match first, then prefix/stem match (handles Russian dative like "маме" -> "мама")
  const exact = contacts.find((c) => c.name.trim().toLowerCase() === q);
  if (exact) return exact;
  const stem = q.length >= 4 ? q.slice(0, -1) : q;
  return contacts.find((c) => {
    const n = c.name.trim().toLowerCase();
    const nStem = n.length >= 4 ? n.slice(0, -1) : n;
    return n.startsWith(stem) || q.startsWith(nStem);
  });
}

function extractMapProviderOverride(text: string): {
  provider?: MapProvider;
  cleaned: string;
} {
  let cleaned = text;
  let provider: MapProvider | undefined;

  const wazeRe = /(?:(?<![a-zа-яё0-9])(?:через|в|на|by|via|with|in|using)\s+)?(?<![a-zа-яё0-9])(waze|вейз[еа]?)(?![a-zа-яё0-9])/i;
  const gmapsRe =
    /(?:(?<![a-zа-яё0-9])(?:через|в|на|by|via|with|in|using)\s+)?(?<![a-zа-яё0-9])(google\s*maps|гугл\s*карт[ыах]?)(?![a-zа-яё0-9])/i;
  const amapsRe =
    /(?:(?<![a-zа-яё0-9])(?:через|в|на|by|via|with|in|using)\s+)?(?<![a-zа-яё0-9])(apple\s*maps|эппл\s*карт[ыах]?)(?![a-zа-яё0-9])/i;

  if (wazeRe.test(cleaned)) {
    provider = "waze";
    cleaned = cleaned.replace(wazeRe, " ").replace(/\s+/g, " ").trim();
  } else if (gmapsRe.test(cleaned)) {
    provider = "google";
    cleaned = cleaned.replace(gmapsRe, " ").replace(/\s+/g, " ").trim();
  } else if (amapsRe.test(cleaned)) {
    provider = "apple";
    cleaned = cleaned.replace(amapsRe, " ").replace(/\s+/g, " ").trim();
  }
  return { provider, cleaned };
}

function extractTravelMode(text: string): { mode: TravelMode; cleaned: string } {
  let cleaned = text;
  if (/(?<![a-zа-яё0-9])(пешком|walk|walking|on\s+foot)(?![a-zа-яё0-9])/i.test(cleaned)) {
    cleaned = cleaned.replace(/(?<![a-zа-яё0-9])(пешком|walk|walking|on\s+foot)(?![a-zа-яё0-9])/gi, " ").replace(/\s+/g, " ").trim();
    return { mode: "walking", cleaned };
  }
  if (/(?<![a-zа-яё0-9])(на\s+транспорте|общественн[а-яёa-z0-9]*\s+транспорт[а-яёa-z0-9]*|автобус[а-яёa-z0-9]*|метро|transit|public\s+transit|bus|train)(?![a-zа-яё0-9])/i.test(cleaned)) {
    cleaned = cleaned
      .replace(/(?<![a-zа-яё0-9])(на\s+автобусе|на\s+метро|автобус[а-яё]*|метро|на\s+транспорте|общественн[а-яёa-z0-9]*\s+транспорт[а-яёa-z0-9]*|by\s+transit|transit|public\s+transit)(?![a-zа-яё0-9])/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return { mode: "transit", cleaned };
  }
  if (/(?<![a-zа-яё0-9])(на\s+велосипеде|велосипед[а-яёa-z0-9]*|cycling|bike|bicycle)(?![a-zа-яё0-9])/i.test(cleaned)) {
    cleaned = cleaned
      .replace(/(?<![a-zа-яё0-9])(на\s+велосипеде|by\s+bike|cycling|bike|bicycle)(?![a-zа-яё0-9])/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return { mode: "cycling", cleaned };
  }
  return { mode: "driving", cleaned };
}

function makeShortcutAction(
  ctx: ParseContext,
  lang: Lang,
  payload: string,
  title: string,
  summary: string,
  spoken: string
): ParsedAction {
  const url = buildShortcutUrl({
    shortcutName: "SayDone",
    payload,
    callbackUrl: ctx.settings.useShortcutCallback ? ctx.callbackUrl : undefined,
  });
  return {
    kind: "shortcut",
    title,
    summary,
    spoken,
    primaryUrl: url,
    links: [
      {
        label: lang === "ru" ? "Запустить через Команду SayDone" : "Run via SayDone Shortcut",
        url,
        primary: true,
      },
    ],
    needsShortcut: true,
    shortcutPayload: payload,
  };
}

export function parseCommand(rawInput: string, ctx: ParseContext): ParsedAction {
  const text = stripFillers(normalize(rawInput));
  const lang = detectLanguage(text, ctx.settings.lang);

  if (!text) {
    return {
      kind: "unknown",
      title: lang === "ru" ? "Скажи или напиши команду" : "Speak or type a command",
      summary:
        lang === "ru"
          ? "Например: «поехали домой», «найди заправку рядом» или «таймер на 10 минут»."
          : 'For example: "drive home", "find fuel nearby", or "timer for 10 minutes".',
      spoken: "",
    };
  }

  // 1. Safety gate (banking, crypto wallets, passwords, 2FA/OTP, payment cards)
  const safety = checkCommandSafety(text, lang);
  if (safety.blocked) {
    return {
      kind: "blocked",
      title: lang === "ru" ? "Заблокировано правилами безопасности" : "Blocked by safety rules",
      summary: safety.reason || "",
      spoken: safety.reason || "",
    };
  }

  // 2. Honest iOS platform limits (cannot tap inside other apps, read other screens, or listen in background)
  if (
    /(нажми\s+кнопку\s+в\s+|прочитай\s+экран\s+другого|читай\s+экран|слушай\s+в\s+фоне|работай\s+в\s+фоне|tap\s+inside\s+other|read\s+other\s+screen|listen\s+in\s+the?\s*background)/i.test(
      text
    )
  ) {
    const msg =
      lang === "ru"
        ? "iOS не разрешает веб-приложению нажимать кнопки внутри других приложений, читать их экраны или слушать в фоне."
        : "iOS does not allow a web app to tap inside other apps, read other screens, or listen in the background.";
    return {
      kind: "unsupported",
      title: lang === "ru" ? "Ограничение iOS" : "iOS limitation",
      summary: msg,
      spoken: msg,
    };
  }

  // 2b. Shortcuts: Camera photo / selfie
  if (/(?<![a-zа-яё0-9])(сделай\s+(?:фото|снимок|фотку|фотографию|селфи)|сфоткай|сфотографируй|селфи|фотоаппарат|take\s+(?:a\s+)?(?:photo|picture|pic|selfie)|selfie|snap\s+a\s+photo)(?![a-zа-яё0-9])/i.test(text)) {
    const front = /(селфи|фронтальн|selfie|front)/i.test(text);
    const title = lang === "ru" ? (front ? "Селфи" : "Сделать фото") : front ? "Take a selfie" : "Take a photo";
    return makeShortcutAction(
      ctx,
      lang,
      "photo|" + (front ? "front" : "back"),
      title,
      lang === "ru" ? "Команда «SayDone» сделает снимок и сохранит его в Фото." : 'The "SayDone" Shortcut takes a picture and saves it to Photos.',
      title
    );
  }

  // 3. Shortcuts: Flashlight
  if (/(?<![a-zа-яё0-9])(фонарик|flashlight|torch)(?![a-zа-яё0-9])/i.test(text)) {
    const state = /(?<![a-zа-яё0-9])(выкл|выключи|off|disable|stop)(?![a-zа-яё0-9])/i.test(text)
      ? "off"
      : /(?<![a-zа-яё0-9])(вкл|включи|on|enable)(?![a-zа-яё0-9])/i.test(text)
        ? "on"
        : "toggle";
    const title =
      lang === "ru"
        ? state === "off"
          ? "Выключить фонарик"
          : state === "on"
            ? "Включить фонарик"
            : "Переключить фонарик"
        : state === "off"
          ? "Turn off flashlight"
          : state === "on"
            ? "Turn on flashlight"
            : "Toggle flashlight";
    return makeShortcutAction(
      ctx,
      lang,
      `flashlight|${state}`,
      title,
      lang === "ru"
        ? "Запустит Команду Apple «SayDone» для управления фонариком."
        : 'Runs the "SayDone" Apple Shortcut to control the flashlight.',
      title
    );
  }

  // 4. Shortcuts: Timer
  const timerMatch = text.match(
    /(?:таймер|поставь\s+таймер|засеки|timer|set\s+(?:a\s+)?timer)(?:\s+(?:на|for))?\s+(\d+)\s*(час[а-яёa-z0-9]*|мин[а-яёa-z0-9]*|сек[а-яёa-z0-9]*|h|hr|hour[а-яёa-z0-9]*|m|min[а-яёa-z0-9]*|s|sec[а-яёa-z0-9]*)?/i
  );
  if (timerMatch) {
    const num = Math.max(1, parseInt(timerMatch[1], 10));
    const unitRaw = (timerMatch[2] || "min").toLowerCase();
    const minutes = /^(час|h)/.test(unitRaw)
      ? num * 60
      : /^(сек|s)/.test(unitRaw)
        ? Math.max(1, Math.round(num / 60))
        : num;
    const title =
      lang === "ru" ? `Таймер на ${minutes} мин` : `Timer for ${minutes} min`;
    return makeShortcutAction(
      ctx,
      lang,
      `timer|${minutes}`,
      title,
      lang === "ru"
        ? `Запустит Команду «SayDone» с таймером на ${minutes} мин.`
        : `Runs the "SayDone" Shortcut to start a ${minutes}-minute timer.`,
      title
    );
  }

  // 5. Shortcuts: Alarm
  const alarmMatch = text.match(
    /(?:будильник|разбуди|alarm|wake\s+me)(?:\s+(?:на|в|for|at))?\s+(\d{1,2})(?:[:.](\d{2}))?/i
  );
  if (alarmMatch) {
    const hh = String(Math.min(23, Math.max(0, parseInt(alarmMatch[1], 10)))).padStart(2, "0");
    const mm = String(Math.min(59, Math.max(0, parseInt(alarmMatch[2] || "0", 10)))).padStart(2, "0");
    const timeStr = `${hh}:${mm}`;
    const title = lang === "ru" ? `Будильник на ${timeStr}` : `Alarm for ${timeStr}`;
    return makeShortcutAction(
      ctx,
      lang,
      `alarm|${timeStr}`,
      title,
      lang === "ru"
        ? `Создаст будильник на ${timeStr} через Команду «SayDone».`
        : `Creates an alarm for ${timeStr} via the "SayDone" Shortcut.`,
      title
    );
  }

  // 6. Shortcuts: Battery
  if (/(?<![a-zа-яё0-9])(батаре[а-яё]*|заряд[а-яё]*|сколько\s+процентов|battery(\s+level)?)(?![a-zа-яё0-9])/i.test(text)) {
    const title = lang === "ru" ? "Уровень заряда батареи" : "Check battery level";
    return makeShortcutAction(
      ctx,
      lang,
      "battery|",
      title,
      lang === "ru"
        ? "Команда «SayDone» проверит и озвучит заряд iPhone."
        : 'The "SayDone" Shortcut checks and speaks the iPhone battery level.',
      title
    );
  }

  // 7. Shortcuts: Volume & Brightness
  const volMatch = text.match(/(?:громкость|звук|volume)\s*(?:на\s+|to\s+)?(\d{1,3})\s*%?/i);
  if (volMatch) {
    const pct = Math.min(100, Math.max(0, parseInt(volMatch[1], 10)));
    const title = lang === "ru" ? `Громкость ${pct}%` : `Volume ${pct}%`;
    return makeShortcutAction(
      ctx,
      lang,
      `volume|${pct}`,
      title,
      lang === "ru"
        ? `Установит громкость медиа на ${pct}% через Команду «SayDone».`
        : `Sets media volume to ${pct}% via the "SayDone" Shortcut.`,
      title
    );
  }

  const brightMatch = text.match(/(?:яркость|brightness)\s*(?:на\s+|to\s+)?(\d{1,3})\s*%?/i);
  if (brightMatch) {
    const pct = Math.min(100, Math.max(0, parseInt(brightMatch[1], 10)));
    const title = lang === "ru" ? `Яркость ${pct}%` : `Brightness ${pct}%`;
    return makeShortcutAction(
      ctx,
      lang,
      `brightness|${pct}`,
      title,
      lang === "ru"
        ? `Установит яркость экрана на ${pct}% через Команду «SayDone».`
        : `Sets screen brightness to ${pct}% via the "SayDone" Shortcut.`,
      title
    );
  }

  // 8. Shortcuts: Focus mode
  const focusMatch = text.match(
    /(?:(включи|выключи|turn\s+on|turn\s+off|set)\s+)?(?:режим\s+)?(?:фокус[а-яёa-z0-9]*|не\s+беспокоить|focus|do\s+not\s+disturb)(?:\s+(.+))?/i
  );
  if (focusMatch) {
    const off = /(?<![a-zа-яё0-9])(выкл|выключи|off)(?![a-zа-яё0-9])/i.test(text);
    const modeName = off
      ? "off"
      : stripPunct(focusMatch[2] || (/не\s+беспокоить|do\s+not\s+disturb/i.test(text) ? "Do Not Disturb" : "Driving"));
    const title = off
      ? lang === "ru"
        ? "Выключить Фокус"
        : "Turn off Focus"
      : lang === "ru"
        ? `Фокус: ${modeName}`
        : `Focus: ${modeName}`;
    return makeShortcutAction(
      ctx,
      lang,
      `focus|${modeName}`,
      title,
      lang === "ru"
        ? "Переключит режим «Фокусирование» через Команду «SayDone»."
        : 'Toggles Focus mode via the "SayDone" Shortcut.',
      title
    );
  }

  // 9. Shortcuts: Home scene
  const homeSceneMatch = text.match(
    /(?:умн[а-яё]*\s+дом|сцен[а-яё]*|home\s+scene|smart\s+home)(?:\s+(?:сцен[а-яё]*|включи|запусти|run|set))?\s+(.+)/i
  );
  if (homeSceneMatch) {
    const scene = stripPunct(homeSceneMatch[1]);
    const title = lang === "ru" ? `Сцена «Дом»: ${scene}` : `Home scene: ${scene}`;
    return makeShortcutAction(
      ctx,
      lang,
      `home|${scene}`,
      title,
      lang === "ru"
        ? `Запустит сцену Apple Home «${scene}» через Команду «SayDone».`
        : `Runs Apple Home scene "${scene}" via the "SayDone" Shortcut.`,
      title
    );
  }

  // 10. Shortcuts: Reminder
  const remMatch = text.match(
    /^(?:напомни(?:\s+мне)?|добавь\s+напоминание|создай\s+напоминание|remind(?:\s+me)?(?:\s+to)?|add\s+reminder)\s+(.+)$/i
  );
  if (remMatch) {
    const item = stripPunct(remMatch[1]);
    const title = lang === "ru" ? `Напоминание: ${item}` : `Reminder: ${item}`;
    return makeShortcutAction(
      ctx,
      lang,
      `reminder|${item}`,
      title,
      lang === "ru"
        ? "Добавит задачу в Apple Напоминания через Команду «SayDone»."
        : 'Adds an item to Apple Reminders via the "SayDone" Shortcut.',
      title
    );
  }

  // 11. Shortcuts: Calendar event
  const calMatch = text.match(
    /^(?:добавь\s+в\s+календарь|создай\s+событие|календарь\s+событие|add\s+(?:to\s+)?calendar|create\s+(?:calendar\s+)?event)\s+(.+)$/i
  );
  if (calMatch) {
    const rawEvent = stripPunct(calMatch[1]);
    const timePart = rawEvent.match(/(?:\s+(?:в|на|at)\s+)(\d{1,2}[:.]\d{2})/i);
    const eventTitle = timePart ? stripPunct(rawEvent.replace(timePart[0], "")) : rawEvent;
    const eventTime = timePart ? timePart[1].replace(".", ":") : "";
    const title =
      lang === "ru"
        ? `Календарь: ${eventTitle}${eventTime ? " в " + eventTime : ""}`
        : `Calendar: ${eventTitle}${eventTime ? " at " + eventTime : ""}`;
    return makeShortcutAction(
      ctx,
      lang,
      `calendar|${eventTitle}|${eventTime}`,
      title,
      lang === "ru"
        ? "Создаст событие в Apple Календаре через Команду «SayDone»."
        : 'Creates an Apple Calendar event via the "SayDone" Shortcut.',
      title
    );
  }

  // 12. Shortcuts: Note
  const noteMatch = text.match(
    /^(?:запиши\s+заметку|создай\s+заметку|новая\s+заметка|заметка|create\s+note|new\s+note|take\s+a?\s*note)\s+(.+)$/i
  );
  if (noteMatch) {
    const body = stripPunct(noteMatch[1]);
    const title = lang === "ru" ? `Заметка: ${body}` : `Note: ${body}`;
    return makeShortcutAction(
      ctx,
      lang,
      `note|${body}`,
      title,
      lang === "ru"
        ? "Сохранит заметку в Apple Заметки через Команду «SayDone»."
        : 'Saves a note in Apple Notes via the "SayDone" Shortcut.',
      title
    );
  }

  // 13. Music control (Shortcut) vs Music search (Apple Music / Spotify)
  if (
    /^(?:включи\s+музыку|поставь\s+музыку|музыку\s+на\s+паузу|пауза|стоп\s+музык[а-яёa-z0-9]*|следующий\s+трек|предыдущий\s+трек|play\s+music|pause\s+music|pause|next\s+track|previous\s+track|skip\s+track)$/i.test(
      text
    )
  ) {
    const cmd = /пауз|стоп|pause/i.test(text)
      ? "pause"
      : /следующ|next|skip/i.test(text)
        ? "next"
        : /предыдущ|prev/i.test(text)
          ? "prev"
          : "play";
    const labels: Record<string, { ru: string; en: string }> = {
      play: { ru: "Включить музыку", en: "Play music" },
      pause: { ru: "Пауза", en: "Pause music" },
      next: { ru: "Следующий трек", en: "Next track" },
      prev: { ru: "Предыдущий трек", en: "Previous track" },
    };
    const title = labels[cmd][lang];
    return makeShortcutAction(
      ctx,
      lang,
      `music|${cmd}`,
      title,
      lang === "ru"
        ? "Управляет воспроизведением на iPhone через Команду «SayDone»."
        : 'Controls iPhone media playback via the "SayDone" Shortcut.',
      title
    );
  }

  const musicSearchMatch = text.match(
    /^(?:найди\s+(?:песню|трек|музыку)|включи\s+(?:в|на)\s+(spotify|спотифай|apple\s*music)|play\s+(.+?)\s+on\s+(spotify|apple\s*music)|search\s+music)\s*(.*)$/i
  );
  if (musicSearchMatch) {
    const isSpotify = /spotify|спотифай/i.test(text);
    const query = stripPunct(
      musicSearchMatch[2] || musicSearchMatch[4] || text.replace(/^(?:найди\s+(?:песню|трек|музыку)|search\s+music)/i, "")
    );
    if (query) {
      const appleUrl = buildAppleMusicSearchUrl(query);
      const spotifyUrl = buildSpotifySearchUrl(query);
      const primary = isSpotify ? spotifyUrl : appleUrl;
      const title = lang === "ru" ? `Музыка: ${query}` : `Music: ${query}`;
      return {
        kind: "music_search",
        title,
        summary:
          lang === "ru"
            ? "Откроет поиск трека в Apple Music или Spotify."
            : "Opens track search in Apple Music or Spotify.",
        spoken: title,
        primaryUrl: primary,
        links: isSpotify
          ? [
              { label: lang === "ru" ? "Открыть в Spotify" : "Open in Spotify", url: spotifyUrl, primary: true },
              { label: lang === "ru" ? "Открыть в Apple Music" : "Open in Apple Music", url: appleUrl },
            ]
          : [
              { label: lang === "ru" ? "Открыть в Apple Music" : "Open in Apple Music", url: appleUrl, primary: true },
              { label: lang === "ru" ? "Открыть в Spotify" : "Open in Spotify", url: spotifyUrl },
            ],
      };
    }
  }

  // 14. Phone Call (always requires explicit confirmation)
  const callMatch = text.match(/^(?:позвони(?:\s+на)?|набери|call|dial)\s+(.+)$/i);
  if (callMatch) {
    const target = stripPunct(callMatch[1]);
    const phoneDigits = sanitizePhone(target);
    if (phoneDigits.replace(/\+/g, "").length >= 5) {
      const url = buildTelUrl(phoneDigits);
      const title = lang === "ru" ? `Позвонить ${phoneDigits}` : `Call ${phoneDigits}`;
      return {
        kind: "call",
        title,
        summary:
          lang === "ru"
            ? "Подтверди перед звонком. iPhone дополнительно спросит разрешение на вызов."
            : "Confirm before calling. iPhone will also show its native call prompt.",
        spoken: title,
        primaryUrl: url,
        links: [{ label: lang === "ru" ? "Подтвердить звонок" : "Confirm call", url, primary: true }],
        needsConfirmation: true,
        confirmLabel: lang === "ru" ? `Позвонить ${phoneDigits}` : `Call ${phoneDigits}`,
      };
    }
    const contact = findContact(target, ctx.settings.contacts);
    if (contact?.phone) {
      const url = buildTelUrl(contact.phone);
      const title = lang === "ru" ? `Позвонить: ${contact.name}` : `Call: ${contact.name}`;
      return {
        kind: "call",
        title,
        summary:
          lang === "ru"
            ? `Номер: ${contact.phone}. Подтверди звонок.`
            : `Number: ${contact.phone}. Confirm to call.`,
        spoken: title,
        primaryUrl: url,
        links: [{ label: lang === "ru" ? `Позвонить ${contact.name}` : `Call ${contact.name}`, url, primary: true }],
        needsConfirmation: true,
        confirmLabel: lang === "ru" ? `Позвонить ${contact.name}` : `Call ${contact.name}`,
      };
    }
    return {
      kind: "needs_contact",
      title: lang === "ru" ? `Контакт «${target}» не найден` : `Contact "${target}" not found`,
      summary:
        lang === "ru"
          ? "Укажи номер телефона или добавь контакт в избранное в Настройках."
          : "Type a phone number or add this contact to Favourites in Settings.",
      spoken: lang === "ru" ? "Контакт не найден. Добавь его в настройках." : "Contact not found. Add it in Settings.",
      missingContactQuery: target,
    };
  }

  // 15. WhatsApp draft (always requires confirmation; user sends)
  const waMatch = text.match(
    /^(?:напиши\s+в\s+whatsapp|отправь\s+в\s+whatsapp|whatsapp|ватсап)\s+(.+)$/i
  );
  if (waMatch) {
    const rest = stripPunct(waMatch[1]);
    const [recipientRaw, ...bodyParts] = rest.split(/[:—–-]|\s+текст\s+/i);
    const body = stripPunct(bodyParts.join(" "));
    const candidate = stripPunct(recipientRaw);
    const phone = sanitizePhone(candidate);
    const contact = phone.replace(/\+/g, "").length >= 5 ? undefined : findContact(candidate, ctx.settings.contacts);
    const targetPhone = phone.replace(/\+/g, "").length >= 5 ? phone : contact?.whatsapp || contact?.phone || "";
    const draftText = targetPhone ? body : rest;
    const url = buildWhatsAppUrl(targetPhone, draftText);
    const who = contact?.name || targetPhone || (lang === "ru" ? "выбрать чат" : "choose chat");
    const title = lang === "ru" ? `WhatsApp: ${who}` : `WhatsApp: ${who}`;
    return {
      kind: "whatsapp",
      title,
      summary:
        lang === "ru"
          ? "Откроет черновик в WhatsApp — отправку ты подтверждаешь сам."
          : "Opens a WhatsApp draft — you tap Send yourself.",
      spoken: title,
      primaryUrl: url,
      links: [{ label: lang === "ru" ? "Открыть черновик WhatsApp" : "Open WhatsApp draft", url, primary: true }],
      needsConfirmation: true,
      confirmLabel: lang === "ru" ? "Открыть WhatsApp" : "Open WhatsApp",
    };
  }

  // 16. Telegram draft (always requires confirmation; user sends)
  const tgMatch = text.match(
    /^(?:напиши\s+в\s+(?:telegram|телеграм)|отправь\s+в\s+(?:telegram|телеграм)|telegram|телеграм)\s+(.+)$/i
  );
  if (tgMatch) {
    const rest = stripPunct(tgMatch[1]);
    const userMatch = rest.match(/^@([a-z0-9_]{3,})(?:[:\s]+(.*))?$/i);
    let username = "";
    let body = "";
    let who = "";
    if (userMatch) {
      username = userMatch[1];
      body = stripPunct(userMatch[2] || "");
      who = `@${username}`;
    } else {
      const [first, ...tail] = rest.split(/[:—–-]/);
      const contact = findContact(first, ctx.settings.contacts);
      if (contact?.telegram) {
        username = contact.telegram;
        body = stripPunct(tail.join(" "));
        who = contact.name;
      } else {
        body = rest;
        who = lang === "ru" ? "выбрать чат" : "choose chat";
      }
    }
    const url = buildTelegramUrl(username, body);
    const title = lang === "ru" ? `Telegram: ${who}` : `Telegram: ${who}`;
    return {
      kind: "telegram",
      title,
      summary:
        lang === "ru"
          ? "Откроет черновик в Telegram — отправку ты подтверждаешь сам."
          : "Opens a Telegram draft — you tap Send yourself.",
      spoken: title,
      primaryUrl: url,
      links: [{ label: lang === "ru" ? "Открыть черновик Telegram" : "Open Telegram draft", url, primary: true }],
      needsConfirmation: true,
      confirmLabel: lang === "ru" ? "Открыть Telegram" : "Open Telegram",
    };
  }

  // 17. Email draft (always requires confirmation; user sends)
  const emailMatch = text.match(
    /^(?:отправь\s+письмо|напиши\s+письмо|письмо|email|mail\s+to)\s+(.+)$/i
  );
  if (emailMatch) {
    const rest = stripPunct(emailMatch[1]);
    const addrMatch = rest.match(/([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i);
    let email = addrMatch ? addrMatch[1] : "";
    let remainder = addrMatch ? stripPunct(rest.replace(addrMatch[1], "")) : rest;
    let who = email;
    if (!email) {
      const [first, ...tail] = rest.split(/[:—–-]/);
      const contact = findContact(first, ctx.settings.contacts);
      if (contact?.email) {
        email = contact.email;
        who = contact.name;
        remainder = stripPunct(tail.join(" "));
      }
    }
    if (!email) {
      return {
        kind: "needs_contact",
        title: lang === "ru" ? "Нужен адрес почты" : "Email address needed",
        summary:
          lang === "ru"
            ? "Укажи email в команде или сохрани контакт в Настройках."
            : "Include an email address or save the contact in Settings.",
        spoken: lang === "ru" ? "Укажи адрес почты." : "Please provide an email address.",
        missingContactQuery: rest,
      };
    }
    const url = buildMailtoUrl(email, "", remainder);
    const title = lang === "ru" ? `Письмо: ${who}` : `Email: ${who}`;
    return {
      kind: "email",
      title,
      summary:
        lang === "ru"
          ? `Откроет черновик письма на ${email} — отправку ты подтверждаешь сам.`
          : `Opens an email draft to ${email} — you tap Send yourself.`,
      spoken: title,
      primaryUrl: url,
      links: [{ label: lang === "ru" ? "Открыть черновик письма" : "Open email draft", url, primary: true }],
      needsConfirmation: true,
      confirmLabel: lang === "ru" ? "Открыть Почту" : "Open Mail",
    };
  }

  // 18. SMS draft (always requires confirmation; user sends)
  const smsMatch = text.match(
    /^(?:напиши\s+смс|отправь\s+смс|смс|напиши\s+сообщение|send\s+sms|sms|text)\s+(.+)$/i
  );
  if (smsMatch) {
    const rest = stripPunct(smsMatch[1]);
    const [recipientRaw, ...bodyParts] = rest.split(/[:—–-]/);
    const body = stripPunct(bodyParts.join(" "));
    const candidate = stripPunct(recipientRaw);
    const phone = sanitizePhone(candidate);
    let targetPhone = phone.replace(/\+/g, "").length >= 5 ? phone : "";
    let who = targetPhone;
    if (!targetPhone) {
      const contact = findContact(candidate, ctx.settings.contacts);
      if (contact?.phone) {
        targetPhone = contact.phone;
        who = contact.name;
      }
    }
    if (!targetPhone) {
      return {
        kind: "needs_contact",
        title: lang === "ru" ? `Контакт «${candidate}» не найден` : `Contact "${candidate}" not found`,
        summary:
          lang === "ru"
            ? "Укажи номер телефона или добавь контакт в избранное в Настройках."
            : "Type a phone number or add this contact to Favourites in Settings.",
        spoken: lang === "ru" ? "Контакт не найден." : "Contact not found.",
        missingContactQuery: candidate,
      };
    }
    const url = buildSmsUrl(targetPhone, body);
    const title = lang === "ru" ? `SMS: ${who}` : `SMS: ${who}`;
    return {
      kind: "sms",
      title,
      summary:
        lang === "ru"
          ? "Откроет черновик в Сообщениях — отправку ты подтверждаешь сам."
          : "Opens a Messages draft — you tap Send yourself.",
      spoken: title,
      primaryUrl: url,
      links: [{ label: lang === "ru" ? "Открыть черновик SMS" : "Open SMS draft", url, primary: true }],
      needsConfirmation: true,
      confirmLabel: lang === "ru" ? "Открыть Сообщения" : "Open Messages",
    };
  }

  // 19. Nearby map search (fuel, food, parking, pharmacy, coffee, etc.)
  const { provider: overrideProvider, cleaned: textWithoutProvider } = extractMapProviderOverride(text);
  const mapProvider = overrideProvider || ctx.settings.defaultMap;

  const nearbyMatch = textWithoutProvider.match(
    /(?:найди|где|покажи|ближайш[а-яё]*|find|nearest|nearby|where\s+is)?\s*(?<![a-zа-яё0-9])(заправк[а-яё]*|азс|поесть|еда|ресторан[а-яё]*|кафе|кофе|парковк[а-яё]*|аптек[а-яё]*|больниц[а-яё]*|fuel|gas\s*station|petrol|food|restaurant|coffee|cafe|parking|pharmacy|hospital)(?![a-zа-яё0-9])(?:\s+(?:рядом|поблизости|near\s*me|nearby))?/i
  );
  const nearbyLeftover = nearbyMatch
    ? textWithoutProvider
        .replace(nearbyMatch[0], " ")
        .replace(/(?<![a-zа-яё0-9])(найди|найти|поищи|покажи|где|есть|можно|ближайш[а-яё]*|рядом|поблизости|недалеко|хочу|нужн[аоы]?|find|show|nearest|nearby|near|me|a|the|any|some|where|is|wheres)(?![a-zа-яё0-9])/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
  if (nearbyMatch && nearbyLeftover.length < 3 && !/^(?:поехали|маршрут|доехать|проложи|drive|directions|navigate)(?![a-zа-яё0-9])/i.test(textWithoutProvider)) {
    const rawCat = nearbyMatch[1].toLowerCase();
    let query = rawCat;
    if (/заправк|азс|fuel|gas|petrol/.test(rawCat)) query = lang === "ru" ? "АЗС" : "gas station";
    else if (/поесть|еда|ресторан|food|restaurant/.test(rawCat)) query = lang === "ru" ? "ресторан" : "restaurant";
    else if (/кафе|кофе|coffee|cafe/.test(rawCat)) query = lang === "ru" ? "кофе" : "coffee";
    else if (/парковк|parking/.test(rawCat)) query = lang === "ru" ? "парковка" : "parking";
    else if (/аптек|pharmacy/.test(rawCat)) query = lang === "ru" ? "аптека" : "pharmacy";
    else if (/больниц|hospital/.test(rawCat)) query = lang === "ru" ? "больница" : "hospital";

    const links = buildMapSearchLinks(query, mapProvider, lang);
    const title = lang === "ru" ? `Рядом: ${query}` : `Nearby: ${query}`;
    return {
      kind: "maps_search",
      title,
      summary:
        lang === "ru"
          ? "Откроет поиск рядом. Если выбранные карты не установлены, нажми Apple Maps."
          : "Opens nearby search. If your chosen app is not installed, tap Apple Maps.",
      spoken: title,
      primaryUrl: links[0].url,
      links,
      meta: { query, provider: mapProvider },
    };
  }

  // 20. Route / Navigation (Home, Work, or arbitrary destination; driving/walking/transit/cycling)
  const { mode, cleaned: routeText } = extractTravelMode(textWithoutProvider);
  const routeMatch = routeText.match(
    /^(?:поехали|едем|доехать|маршрут|проложи\s+маршрут|построй\s+маршрут|навигация|как\s+добраться|навигатор|drive|navigate|directions|route|go|take\s+me)(?:\s+(?:до|в|к|на|to)(?=\s))?\s+(.*)$/i
  );
  const directHomeWork = /^(?:домой|на\s+работу|home|to\s+work|work)$/i.test(routeText);
  const implicitModeRoute = mode !== "driving" && routeText.length > 0;
  if (routeMatch || directHomeWork || implicitModeRoute) {
    let destRaw = stripPunct(routeMatch ? routeMatch[1] : routeText);
    destRaw = destRaw.replace(/^(?:до|в|к|на|to)\s+/i, "").trim();

    if (/^(?:домой|дом|home)$/i.test(destRaw)) {
      const homeAddr = ctx.settings.places.home.trim();
      if (!homeAddr && mapProvider !== "waze") {
        return {
          kind: "needs_place",
          missingPlace: "home",
          title: lang === "ru" ? "Адрес дома не сохранён" : "Home address not saved",
          summary:
            lang === "ru"
              ? "Сохрани адрес «Дом» в Настройках (хранится только на этом iPhone) — или открой «Дом» в Waze."
              : "Save your Home address in Settings (stored only on this iPhone) — or open Home in Waze.",
          spoken: lang === "ru" ? "Сначала сохрани адрес дома в настройках." : "Save your home address in Settings first.",
          links: buildMapRouteLinks("", mode, "waze", lang, "home"),
        };
      }
      const links = buildMapRouteLinks(homeAddr, mode, mapProvider, lang, "home");
      const title = lang === "ru" ? "Маршрут домой" : "Route home";
      return {
        kind: "maps_route",
        title,
        summary: homeAddr
          ? lang === "ru"
            ? `Адрес: ${homeAddr}`
            : `Address: ${homeAddr}`
          : lang === "ru"
            ? "Откроет избранное «Дом» в Waze."
            : "Opens your saved Home favourite in Waze.",
        spoken: title,
        primaryUrl: links[0]?.url,
        links,
        meta: { destination: homeAddr || "home", mode, provider: mapProvider },
      };
    }

    if (/^(?:работ[уае]|на\s+работу|work)$/i.test(destRaw)) {
      const workAddr = ctx.settings.places.work.trim();
      if (!workAddr && mapProvider !== "waze") {
        return {
          kind: "needs_place",
          missingPlace: "work",
          title: lang === "ru" ? "Адрес работы не сохранён" : "Work address not saved",
          summary:
            lang === "ru"
              ? "Сохрани адрес «Работа» в Настройках (хранится только на этом iPhone) — или открой «Работа» в Waze."
              : "Save your Work address in Settings (stored only on this iPhone) — or open Work in Waze.",
          spoken: lang === "ru" ? "Сначала сохрани адрес работы в настройках." : "Save your work address in Settings first.",
          links: buildMapRouteLinks("", mode, "waze", lang, "work"),
        };
      }
      const links = buildMapRouteLinks(workAddr, mode, mapProvider, lang, "work");
      const title = lang === "ru" ? "Маршрут на работу" : "Route to work";
      return {
        kind: "maps_route",
        title,
        summary: workAddr
          ? lang === "ru"
            ? `Адрес: ${workAddr}`
            : `Address: ${workAddr}`
          : lang === "ru"
            ? "Откроет избранное «Работа» в Waze."
            : "Opens your saved Work favourite in Waze.",
        spoken: title,
        primaryUrl: links[0]?.url,
        links,
        meta: { destination: workAddr || "work", mode, provider: mapProvider },
      };
    }

    if (destRaw) {
      const links = buildMapRouteLinks(destRaw, mode, mapProvider, lang);
      const modeLabel: Record<TravelMode, { ru: string; en: string }> = {
        driving: { ru: "на авто", en: "driving" },
        walking: { ru: "пешком", en: "walking" },
        transit: { ru: "транспортом", en: "transit" },
        cycling: { ru: "на велосипеде", en: "cycling" },
      };
      const title = lang === "ru" ? `Маршрут: ${destRaw}` : `Route: ${destRaw}`;
      return {
        kind: "maps_route",
        title,
        summary:
          lang === "ru"
            ? `Режим: ${modeLabel[mode].ru}. Нажми «Начать» в открытых картах, если навигация не стартовала сама.`
            : `Mode: ${modeLabel[mode].en}. Tap Start inside Maps if turn-by-turn does not begin automatically.`,
        spoken: title,
        primaryUrl: links[0]?.url,
        links,
        meta: { destination: destRaw, mode, provider: mapProvider },
      };
    }
  }

  // 21. YouTube search
  const ytMatch = text.match(
    /^(?:найди\s+(?:в|на)\s+(?:youtube|ютуб[е]?)|(?:youtube|ютуб)\s+(?:найди\s+)?|search\s+youtube\s+(?:for\s+)?)(.+)$/i
  );
  if (ytMatch) {
    const query = stripPunct(ytMatch[1]);
    const url = buildYouTubeSearchUrl(query);
    const title = lang === "ru" ? `YouTube: ${query}` : `YouTube: ${query}`;
    return {
      kind: "youtube_search",
      title,
      summary: lang === "ru" ? "Откроет поиск в YouTube." : "Opens search in YouTube.",
      spoken: title,
      primaryUrl: url,
      links: [{ label: lang === "ru" ? "Открыть YouTube" : "Open YouTube", url, primary: true }],
    };
  }

  // 22. Open common app or website
  const openMatch = text.match(/^(?:открой|запусти|перейди\s+на|open|launch|go\s+to)\s+(.+)$/i);
  if (openMatch) {
    const target = stripPunct(openMatch[1]);
    const lower = target.toLowerCase();
    if (COMMON_APP_LINKS[lower]) {
      const app = COMMON_APP_LINKS[lower];
      const title = lang === "ru" ? `Открыть ${app.label}` : `Open ${app.label}`;
      return {
        kind: "open_url",
        title,
        summary: lang === "ru" ? `Откроет ${app.label} по официальной ссылке.` : `Opens ${app.label} via its documented link.`,
        spoken: title,
        primaryUrl: app.url,
        links: [{ label: title, url: app.url, primary: true }],
      };
    }
    if (/^[a-z0-9-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(target) || /^https?:\/\//i.test(target)) {
      const url = /^https?:\/\//i.test(target) ? target : `https://${target}`;
      if (isBlockedUrl(url)) {
        const msg =
          lang === "ru"
            ? "Этот сайт относится к банкам, кошелькам или менеджерам паролей и заблокирован."
            : "This site is a bank, wallet, or password manager and is blocked.";
        return {
          kind: "blocked",
          title: lang === "ru" ? "Заблокировано" : "Blocked",
          summary: msg,
          spoken: msg,
        };
      }
      const title = lang === "ru" ? `Открыть ${target}` : `Open ${target}`;
      return {
        kind: "open_url",
        title,
        summary: lang === "ru" ? `Откроет ${url} в Safari.` : `Opens ${url} in Safari.`,
        spoken: title,
        primaryUrl: url,
        links: [{ label: title, url, primary: true }],
      };
    }
  }

  // 22b. Generic place search: "найди X", "где ближайший X", "покажи X", "find X"
  const genMatch = text.match(
    /^(?:найди|найти|поищи|покажи|где\s+находится|где\s+ближайш[а-яё]*|где\s+есть|где|ближайш[а-яё]*|нужн[аоы]?|find|show|locate|where\s+is|wheres|nearest)\s+(.+)$/i
  );
  if (genMatch) {
    const q = stripPunct(
      genMatch[1]
        .replace(/^(?:ближайш[а-яё]*|the|a|an|nearest|closest)\s+/i, "")
        .replace(/\s+(?:рядом|поблизости|недалеко|близко|nearby|near\s+me|around\s+here|close\s+by)$/i, "")
    );
    if (q) {
      const links = buildMapSearchLinks(q, mapProvider, lang);
      const title = lang === "ru" ? `Найти: ${q}` : `Find: ${q}`;
      return {
        kind: "maps_search",
        title,
        summary: lang === "ru" ? "Покажу на карте рядом с тобой." : "Shows it on the map near you.",
        spoken: title,
        primaryUrl: links[0].url,
        links,
        meta: { query: q, provider: mapProvider },
      };
    }
  }

  // 23. Web search
  const webMatch = text.match(
    /^(?:найди\s+в\s+интернете|поищи\s+в\s+интернете|погугли|загугли|гугл|search\s+the\s+web\s+for|search(?:\s+for)?|google)\s+(.+)$/i
  );
  if (webMatch) {
    const query = stripPunct(webMatch[1]);
    const url = buildWebSearchUrl(query);
    const title = lang === "ru" ? `Поиск: ${query}` : `Search: ${query}`;
    return {
      kind: "web_search",
      title,
      summary: lang === "ru" ? "Откроет веб-поиск в Safari." : "Opens web search in Safari.",
      spoken: title,
      primaryUrl: url,
      links: [{ label: lang === "ru" ? "Открыть поиск" : "Open web search", url, primary: true }],
    };
  }

  return {
    kind: "unknown",
    title: lang === "ru" ? "Не понял команду" : "I didn't understand that",
    summary:
      lang === "ru"
        ? "Попробуй: «поехали домой», «найди заправку рядом», «позвони ...», «таймер на 10 минут», «включи фонарик»."
        : 'Try: "drive home", "find fuel nearby", "call ...", "timer for 10 minutes", or "turn on flashlight".',
    spoken: lang === "ru" ? "Не понял команду." : "I did not understand that command.",
  };
}

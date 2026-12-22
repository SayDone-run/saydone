/**
 * SayDone iPhone — Local RU & EN command parser (no API key, no network).
 */

const SITE_ALIASES = {
  google: "https://www.google.com",
  "гугл": "https://www.google.com",
  youtube: "https://www.youtube.com",
  "ютуб": "https://www.youtube.com",
  wikipedia: "https://en.wikipedia.org",
  "википедия": "https://ru.wikipedia.org",
  "википедию": "https://ru.wikipedia.org",
  github: "https://github.com",
  "гитхаб": "https://github.com",
  reddit: "https://www.reddit.com",
  "реддит": "https://www.reddit.com",
  habr: "https://habr.com",
  "хабр": "https://habr.com",
  duckduckgo: "https://duckduckgo.com",
  news: "https://news.ycombinator.com",
};

function stripQuotes(s) {
  return String(s || "")
    .trim()
    .replace(/^[«"'„]+|[»"'“]+$/g, "")
    .trim();
}

function cleanTarget(s) {
  const cleaned = stripQuotes(s)
    .replace(/^(?:на\s+)?(?:кнопку|кнопка|ссылку|ссылка|элемент|пункт|поле|вкладку)\s+/i, "")
    .replace(/^(?:the\s+)?(?:(?:button|link|item|tab|field)\s+)?/i, "")
    .replace(/\s+(?:button|link|field)$/i, "")
    .trim();
  return stripQuotes(cleaned);
}

export function normalizeSiteUrl(raw) {
  const cleaned = stripQuotes(raw).replace(/[.,!?;]+$/g, "").trim();
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  if (SITE_ALIASES[lower]) return SITE_ALIASES[lower];

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch {
      return null;
    }
  }

  // Domain-like string: contains a dot and valid host chars, no spaces
  if (!/\s/.test(cleaned) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(cleaned)) {
    return "https://" + cleaned;
  }

  return null;
}

/**
 * Parse a Russian or English command string into a structured intent.
 * Returns one of:
 * - { type: "stop" }
 * - { type: "back" }
 * - { type: "scroll", direction: "up" | "down" | "top" | "bottom" }
 * - { type: "read" }
 * - { type: "open", url: string, raw: string }
 * - { type: "search", query: string }
 * - { type: "type", text: string, field: string }
 * - { type: "tap", target: string }
 * - { type: "unknown", raw: string }
 */
export function parseCommand(input) {
  const raw = String(input || "").trim();
  if (!raw) return { type: "unknown", raw: "" };

  const normalized = raw.replace(/\s+/g, " ").replace(/[.!?]+$/g, "").trim();
  const lower = normalized.toLowerCase();

  // 1. STOP
  if (
    /^(стоп|стой|останови|остановись|хватит|прекрати|отмена|отмени|закрой|тихо|молчи|stop|cancel|halt|quiet|silence|shut up|close)$/i.test(
      lower,
    )
  ) {
    return { type: "stop" };
  }

  // 2. GO BACK
  if (
    /^(назад|вернись|вернись назад|вернуться|вернуться назад|предыдущая страница|предыдущую страницу|back|go back|previous|previous page)$/i.test(
      lower,
    )
  ) {
    return { type: "back" };
  }

  // 3. SCROLL TOP / BOTTOM / UP / DOWN
  if (
    /^(в начало|в самый верх|на самый верх|наверх страницы|прокрути в начало|прокрути наверх до конца|вверх до конца|до самого верха|scroll to top|scroll top|go to top|top of page|back to top|top)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "top" };
  }
  if (
    /^(в конец|в самый низ|вниз до конца|прокрути в конец|прокрути до конца|прокрути вниз до конца|до самого низа|scroll to bottom|scroll bottom|go to bottom|bottom of page|bottom)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "bottom" };
  }
  if (
    /^(вверх|наверх|выше|прокрути вверх|прокрути наверх|листай вверх|пролистай вверх|скролл вверх|scroll up|page up|move up|up)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "up" };
  }
  if (
    /^(вниз|ниже|прокрути вниз|листай вниз|пролистай вниз|скролл вниз|дальше|scroll down|page down|move down|down)$/i.test(
      lower,
    )
  ) {
    return { type: "scroll", direction: "down" };
  }

  // 4. READ ALOUD
  if (
    /^(прочитай|прочитай страницу|прочитай вслух|прочитай текст|читай|читай страницу|читай вслух|озвучь|озвучь страницу|read|read aloud|read page|read the page|read this|read this page|speak)$/i.test(
      lower,
    )
  ) {
    return { type: "read" };
  }

  // 5. TYPE / FILL INTO NAMED FIELD
  // RU: "в поле <field> введи/напиши <text>"
  let m = normalized.match(
    /^в\s+(?:поле\s+)?(.+?)\s+(?:введи|напиши|напечатай|вставь)\s+(.+)$/i,
  );
  if (m) {
    return { type: "type", field: cleanTarget(m[1]), text: stripQuotes(m[2]) };
  }

  // RU: "введи/напиши/напечатай/вставь <text> в [поле] <field>"
  m = normalized.match(
    /^(?:введи|напиши|напечатай|вставь)\s+(.+?)\s+в\s+(?:поле\s+)?(.+)$/i,
  );
  if (m) {
    return { type: "type", text: stripQuotes(m[1]), field: cleanTarget(m[2]) };
  }

  // RU: "заполни [поле] <field> [значением|текстом] <text>"
  m = normalized.match(
    /^заполни\s+(?:поле\s+)?(.+?)\s+(?:значением|текстом)\s+(.+)$/i,
  );
  if (m) {
    return { type: "type", field: cleanTarget(m[1]), text: stripQuotes(m[2]) };
  }

  // EN: "type/enter/write <text> in/into [the] <field>"
  m = normalized.match(
    /^(?:type|enter|write|put)\s+(.+?)\s+(?:into|in)\s+(.+)$/i,
  );
  if (m) {
    return { type: "type", text: stripQuotes(m[1]), field: cleanTarget(m[2]) };
  }

  // EN: "fill [in] <field> with <text>"
  m = normalized.match(/^fill\s+(?:in\s+)?(.+?)\s+with\s+(.+)$/i);
  if (m) {
    return { type: "type", field: cleanTarget(m[1]), text: stripQuotes(m[2]) };
  }

  // 6. SEARCH
  m = normalized.match(
    /^(?:найди|поищи|поиск|загугли|ищи|search\s+for|search|find|google|look\s+up)\s+(.+)$/i,
  );
  if (m) {
    const query = stripQuotes(m[1]);
    if (query) return { type: "search", query };
  }

  // 7. OPEN SITE (or tap if it's a non-URL label like "открой меню")
  m = normalized.match(
    /^(?:открой|открыть|перейди\s+на|зайди\s+на|open|go\s+to|visit|navigate\s+to)\s+(.+)$/i,
  );
  if (m) {
    const candidate = m[1].trim();
    const url = normalizeSiteUrl(candidate);
    if (url) {
      return { type: "open", url, raw: candidate };
    }
    // Not a domain or known site alias -> treat as tapping a link/button with that name
    const target = cleanTarget(candidate);
    if (target) return { type: "tap", target };
  }

  // 8. TAP / CLICK BUTTON OR LINK
  m = normalized.match(
    /^(?:нажми\s+на|нажми|кликни\s+на|кликни|тапни\s+на|тапни|выбери|перейди\s+по|кнопка|tap\s+on|tap|click\s+on|click|press|select|hit)\s+(.+)$/i,
  );
  if (m) {
    const target = cleanTarget(m[1]);
    if (target) return { type: "tap", target };
  }

  // Direct URL typed without verb
  const directUrl = normalizeSiteUrl(normalized);
  if (directUrl && /\./.test(normalized)) {
    return { type: "open", url: directUrl, raw: normalized };
  }

  return { type: "unknown", raw };
}

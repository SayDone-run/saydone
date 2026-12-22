export type SpokenAnswer = "yes" | "no" | "unclear";

const PLAIN_YES =
  "да|ага|угу|давай|конечно|хорошо|окей|ок|так|добре|звичайно|yes|yeah|yep|yup|sure|ok|okay";
const EXPLICIT_YES =
  "подтверждаю|отправляй|отправь|отправить|удаляй|удали|удалить|оплачивай|оплати|оплатить|покупай|заказывай|публикуй|делай|выполняй|" +
  "підтверджую|надсилай|надішли|видаляй|сплачуй|замовляй|виконуй|" +
  "confirm|confirmed|i confirm|approve|approved|send it|delete it|pay|pay it|order it|buy it|post it|go ahead|do it";
const PLAIN_RE = new RegExp(`^(?:${PLAIN_YES})(?: (?:${PLAIN_YES}))?$`, "u");
const EXPLICIT_RE = new RegExp(`^(?:(?:${PLAIN_YES}) )?(?:${EXPLICIT_YES})$`, "u");
const NO_RE =
  /^(?:нет|не|неа|ни|ні|стоп|стой|отмена|отмени|отменить|подожди|погоди|скасуй|скасувати|зачекай|no|nope|not|don't|dont|do not|cancel|stop|wait|never mind|nevermind)(?= |$)/u;

/**
 * Reads a spoken reply to a confirmation. Only a whole phrase that clearly agrees counts as yes,
 * so "да нет", "да, но поменяй тему" or background talk never approve anything.
 * A payment or another critical action needs a word that names it, not just "да".
 */
export function parseSpokenConfirm(text: string, critical: boolean): SpokenAnswer {
  const clean = text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/’/g, "'")
    .replace(/[^\p{L}' ]+/gu, " ")
    .replace(/(?<!\p{L})(?:ну|пожалуйста|будь ласка|please)(?!\p{L})/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (NO_RE.test(clean)) return "no";
  if (EXPLICIT_RE.test(clean)) return "yes";
  return !critical && PLAIN_RE.test(clean) ? "yes" : "unclear";
}

/** The question asked aloud, in the language the person was speaking. */
export function spokenConfirmQuestion(command: string, target: string, critical: boolean): string {
  const what = target.replace(/\s+/g, " ").trim().slice(0, 80);
  if (/[іїєґ]/iu.test(command)) return `${what}. ${critical ? "Скажи «підтверджую» або «ні»." : "Виконати? Так чи ні?"}`;
  if (/[а-яё]/iu.test(command)) return `${what}. ${critical ? "Скажи «подтверждаю» или «нет»." : "Выполнить? Да или нет?"}`;
  return `${what}. ${critical ? "Say confirm, or no." : "Go ahead? Yes or no?"}`;
}

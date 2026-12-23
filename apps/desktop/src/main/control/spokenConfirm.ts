export type SpokenAnswer = "yes" | "no" | "unclear";

const PLAIN = [
  "да", "ага", "угу", "давай", "конечно", "хорошо", "отлично", "супер", "окей", "о'кей", "ок", "можно", "верно", "правильно",
  "все верно", "все правильно", "все хорошо", "так", "добре", "звичайно", "гаразд", "можна", "все вірно",
  "yes", "yeah", "yep", "yup", "sure", "ok", "okay", "great", "perfect", "looks good", "that's right", "correct",
  "ja", "klar", "genau", "oui", "d'accord", "sí", "si", "claro", "vale", "sim", "sì", "va bene", "tak", "dobrze", "jā", "labi", "evet", "tamam",
];
const EXPLICIT = [
  "подтверждаю", "отправляй", "отправь", "отправить", "можно отправлять", "можешь отправлять", "удаляй", "удали", "удалить",
  "оплачивай", "оплати", "оплатить", "покупай", "заказывай", "публикуй", "делай", "выполняй",
  "підтверджую", "надсилай", "надішли", "можна надсилати", "видаляй", "сплачуй", "замовляй", "виконуй",
  "confirm", "confirmed", "i confirm", "approve", "approved", "send", "send it", "you can send it", "delete it", "pay", "pay it",
  "order it", "buy it", "post it", "go ahead", "do it",
  "bestätigt", "senden", "sende es", "abschicken", "envoie", "envoyer", "envía", "envíalo", "envia", "invia", "wyślij", "sūti", "gönder",
];
/** Words that only point at what was just asked about. */
const IT = ["это", "его", "ее", "ей", "ему", "им", "все", "це", "йому", "їй", "it", "to him", "to her", "to them"];
const longestFirst = (list: string[]) => [...list].sort((x, y) => y.length - x.length);
const PHRASES = longestFirst([...PLAIN, ...EXPLICIT, ...IT]);
const NO_RE =
  /^(?:нет|не|неа|ни|ні|стоп|стой|отмена|отмени|отменить|подожди|погоди|скасуй|скасувати|зачекай|no|nope|not|don't|dont|do not|cancel|stop|wait|never mind|nevermind|nein|nicht|non|não|nie|nē|hayır)(?= |$)/u;

/** "Маме" is "мама" and "Андрею" is "Андрей", but "Марине" is not "Мария": only the last letter may differ. */
function sameName(word: string, name: string): boolean {
  let same = 0;
  while (same < word.length && word[same] === name[same]) same++;
  return same >= 3 && same >= word.length - 1 && same >= name.length - 1;
}

/**
 * Reads a spoken reply to a confirmation. Every word has to agree: "да, можно отправлять" is a yes,
 * while "да нет", "да, но поменяй тему", "да, отправь завтра" or background talk never approve anything.
 * `names` are the people the question is about, so "отправляй маме" is a yes only when it goes to mum.
 * A payment or another critical action needs a word that names it, not just "да".
 */
export function parseSpokenConfirm(text: string, critical: boolean, names: string[] = []): SpokenAnswer {
  const plain = (value: string) =>
    value
      .normalize("NFC")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/’/g, "'")
      .replace(/[^\p{L}' ]+/gu, " ")
      .replace(/(?<!\p{L})(?:ну|пожалуйста|будь ласка|please|bitte|por favor)(?!\p{L})/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  let rest = plain(text);
  if (!rest || NO_RE.test(rest)) return rest ? "no" : "unclear";
  const people = names.map((name) => plain(name).split(" ")[0]).filter(Boolean);
  let agreed = false;
  let named = false;
  while (rest) {
    const phrase = PHRASES.find((p) => rest === p || rest.startsWith(`${p} `));
    if (phrase) {
      agreed ||= PLAIN.includes(phrase);
      named ||= EXPLICIT.includes(phrase);
      rest = rest.slice(phrase.length).trim();
      continue;
    }
    const word = rest.split(" ")[0];
    // A name counts only right after the word that says what to do.
    if (!named || !people.some((name) => sameName(word, name))) return "unclear";
    rest = rest.slice(word.length).trim();
  }
  return named || (agreed && !critical) ? "yes" : "unclear";
}

/** The question asked aloud, in the language the person was speaking. */
export function spokenConfirmQuestion(
  command: string,
  target: string,
  critical: boolean,
  earlier?: { state: "unclear" | "done"; at: number },
): string {
  const question = plainQuestion(command, target, critical);
  if (!earlier) return question;
  const time = new Date(earlier.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const done = earlier.state === "done";
  if (/[іїєґ]/iu.test(command)) return `${done ? `Це вже зроблено о ${time}` : `О ${time} це могло вже виконатися`}. ${question}`;
  if (/[а-яё]/iu.test(command)) return `${done ? `Это уже сделано в ${time}` : `В ${time} это могло уже выполниться`}. ${question}`;
  return `${done ? `This was already done at ${time}` : `This may already have gone through at ${time}`}. ${question}`;
}

function plainQuestion(command: string, target: string, critical: boolean): string {
  const what = target.replace(/\s+/g, " ").trim().slice(0, 80);
  if (/[іїєґ]/iu.test(command)) return `${what}. ${critical ? "Скажи «підтверджую» або «ні»." : "Виконати? Так чи ні?"}`;
  if (/[а-яё]/iu.test(command)) return `${what}. ${critical ? "Скажи «подтверждаю» или «нет»." : "Выполнить? Да или нет?"}`;
  return `${what}. ${critical ? "Say confirm, or no." : "Go ahead? Yes or no?"}`;
}

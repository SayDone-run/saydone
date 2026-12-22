/**
 * Vocabulary for local photo search.
 *
 * The image model understands English best. Common Russian search words are turned into English here;
 * a query with any unknown word is searched in Russian as typed instead of being half-translated.
 */

const RU_ENDINGS =
  "(?:ами|ями|ыми|ими|ого|его|ому|ему|ая|яя|ое|ее|ые|ие|ый|ий|ой|ей|ую|юю|ою|ею|ью|ом|ем|ём|ам|ям|ах|ях|ов|ев|ёв|ым|им|ых|их|а|я|ы|и|у|ю|е|о|ё|ь|й)?";

/** Phrases first: they mean something different from their separate words. */
const RU_PHRASES: Array<[string, string]> = [
  ["солнечн панел", "solar panels"],
  ["солнечн батаре", "solar panels"],
  ["солнечн модул", "solar panels"],
  ["солнечн электростанци", "solar panel farm"],
  ["стеклянн крыш", "glass roof"],
  ["мансардн окн|окон", "skylight window"],
  ["зенитн фонар", "skylight"],
  ["вилочн погрузчик", "forklift"],
  ["грузов машин|автомобил", "truck"],
  ["легков машин|автомобил", "car"],
  ["стиральн машин", "washing machine"],
  ["швейн машин", "sewing machine"],
  ["строительн площадк", "construction site"],
  ["строительн техник", "construction machinery"],
  ["тепл|теплов насос", "heat pump"],
  ["распределительн щит", "electrical panel box"],
  ["электрическ щит", "electrical panel box"],
  ["печатн плат", "circuit board"],
  ["водительск удостоверени", "driving licence card"],
  ["визитн карточк", "business card"],
  ["горн озер", "mountain lake"],
];

const RU_WORDS: Array<[string, string]> = [
  // Colours and simple qualities
  ["красн", "red"], ["син", "blue"], ["голуб", "light blue"], ["зелен|зелён", "green"], ["бел", "white"],
  ["черн|чёрн", "black"], ["желт|жёлт", "yellow"], ["оранжев", "orange"], ["сер", "grey"],
  ["коричнев", "brown"], ["розов", "pink"], ["фиолетов", "purple"], ["серебрист", "silver"],
  ["больш", "large"], ["маленьк", "small"], ["нов", "new"], ["стар", "old"], ["деревянн", "wooden"],
  ["металлическ", "metal"], ["стеклянн", "glass"], ["пластиков", "plastic"], ["кирпичн", "brick"],
  ["бетонн", "concrete"], ["промышленн", "industrial"], ["картонн", "cardboard"], ["бумажн", "paper"],
  ["солнечн", "sunny"], ["электрическ", "electric"], ["офисн", "office"], ["строительн", "construction"],
  ["горн", "mountain"],
  // Solar and energy
  ["инвертор", "solar inverter box on a wall"], ["аккумулятор", "battery"], ["батаре", "battery"],
  ["электростанци", "power plant"], ["трансформатор", "electrical transformer"], ["генератор", "generator"],
  ["провод", "wires"], ["кабел", "cable"], ["розетк|розеток", "power socket"], ["счетчик|счётчик", "electricity meter"],
  ["ветряк", "wind turbine"], ["кондиционер", "air conditioner unit"], ["котел|котёл|котл", "boiler"],
  // Buildings
  ["крыш", "roof"], ["кровл", "roof"], ["окн|окон|окошк", "window"], ["двер", "door"], ["стен", "wall"], ["фасад", "building facade"],
  ["здани", "building"], ["дом", "house"], ["склад", "warehouse"], ["завод", "factory"], ["цех", "factory floor"],
  ["ангар", "hangar"], ["гараж", "garage"], ["магазин", "shop"], ["офис", "office"], ["теплиц", "greenhouse"],
  ["стройк|строек", "construction site"], ["забор", "fence"], ["лестниц", "stairs"], ["балкон", "balcony"],
  ["мост", "bridge"], ["башн|башен", "tower"], ["кухн|кухон", "kitchen"], ["ванн", "bathroom"], ["комнат", "room"],
  // Equipment and tools
  ["оборудовани", "industrial equipment"], ["станок|станк", "industrial machine tool"], ["инструмент", "hand tools"],
  ["дрел", "electric drill"], ["шуруповерт|шуруповёрт", "cordless screwdriver"], ["погрузчик", "loader vehicle"],
  ["экскаватор", "excavator"], ["бульдозер", "bulldozer"], ["кран", "crane"], ["трактор", "tractor"],
  ["насос", "pump"], ["компрессор", "air compressor"], ["двигател", "engine"], ["робот", "robot"],
  ["принтер", "printer"], ["холодильник", "refrigerator"],
  // Vehicles
  ["машин", "car"], ["автомобил", "car"], ["авто", "car"], ["тачк|тачек", "car"], ["грузовик", "truck"],
  ["фургон", "delivery van"], ["микроавтобус", "minibus"], ["автобус", "bus"], ["мотоцикл", "motorcycle"],
  ["велосипед", "bicycle"], ["самокат", "scooter"], ["прицеп", "trailer"], ["лодк|лодок", "boat"], ["корабл", "ship"],
  ["самолет|самолёт", "airplane"], ["поезд", "train"], ["колес|колёс", "wheel"], ["номер", "number plate"],
  // Products and things
  ["товар", "product"], ["продукт", "product"], ["упаковк|упаковок", "product packaging"], ["коробк|коробок", "cardboard box"],
  ["бутылк|бутылок", "bottle"], ["банк|банок", "jar"], ["флакон", "small bottle"], ["этикетк|этикеток", "product label"],
  ["обув", "shoes"], ["кроссовк|кроссовок", "sneakers"], ["одежд", "clothes"], ["футболк|футболок", "t-shirt"], ["плать", "dress"],
  ["сумк|сумок", "handbag"], ["час", "watch"], ["очк", "glasses"], ["телефон", "phone"], ["смартфон", "smartphone"],
  ["ноутбук", "laptop"], ["компьютер", "computer"], ["монитор", "computer monitor"], ["камер", "camera"],
  ["наушник", "headphones"], ["мебел", "furniture"], ["стул", "chair"], ["кресл", "armchair"], ["стол", "table"],
  ["диван", "sofa"], ["ламп", "lamp"], ["чашк|чашек", "cup"], ["бокал", "wine glass"], ["вин", "wine"],
  ["паллет|поддон", "pallets"], ["труб", "pipes"], ["доск|досок", "boards"], ["плитк|плиток", "tiles"], ["кирпич", "bricks"],
  // Documents and text
  ["документ", "paper document"], ["договор", "contract document"], ["контракт", "contract document"],
  ["чек", "store receipt"], ["квитанци", "payment receipt"], ["счет|счёт", "invoice"], ["накладн", "delivery note document"],
  ["паспорт", "passport"], ["скриншот", "screenshot"], ["вывеск|вывесок", "shop sign"], ["табличк|табличек", "sign plate"],
  ["чертеж|чертёж", "technical drawing"], ["график", "chart"], ["карт", "map"], ["книг", "book"], ["визитк|визиток", "business card"],
  // People, food, nature
  ["человек", "person"], ["люд", "people"], ["мужчин", "man"], ["женщин", "woman"], ["ребенок|ребёнок|ребенк|дет", "child"],
  ["групп", "group of people"], ["портрет", "portrait"], ["встреч", "meeting"], ["совещани", "business meeting"],
  ["ед", "food"], ["обед", "meal"], ["ужин", "dinner"], ["завтрак", "breakfast"], ["коф", "coffee"], ["торт", "cake"],
  ["фрукт", "fruit"], ["цвет|цветк|цветок", "flower"], ["дерев", "tree"], ["лес", "forest"], ["гор", "mountain"],
  ["природ", "nature landscape"], ["озер|озёр", "lake"], ["рек", "river"], ["мор", "sea"], ["пляж", "beach"],
  ["неб", "sky"], ["закат", "sunset"], ["снег", "snow"], ["пол|пол[ея]", "field"], ["город", "city"], ["улиц", "street"],
  ["дорог", "road"], ["парк", "park"], ["сад", "garden"], ["кот|кошк|кошек", "cat"], ["собак|пес|пёс", "dog"], ["птиц", "bird"],
];

const RU_LINK_WORDS: Record<string, string> = {
  на: "on", в: "in", во: "in", с: "with", со: "with", у: "next to", и: "and", под: "under", над: "above",
  возле: "next to", рядом: "next to", около: "next to", из: "of", для: "for", без: "without",
};

const stemRe = (stem: string) => new RegExp(`^(?:${stem})${RU_ENDINGS}$`, "u");
const PHRASES = RU_PHRASES.map(([stems, en]) => ({ parts: stems.split(" ").map(stemRe), en }));
const WORDS = RU_WORDS.map(([stem, en]) => ({ re: stemRe(stem), en, length: stem.length })).sort(
  (a, b) => b.length - a.length,
);

export function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** English wording for a Russian query, or null when any meaningful word is unknown. */
export function translateRussianQuery(tokens: string[]): string | null {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const phrase = PHRASES.find((p) => p.parts.every((re, k) => re.test(tokens[i + k] ?? "")));
    if (phrase) {
      out.push(phrase.en);
      i += phrase.parts.length;
      continue;
    }
    const token = tokens[i++];
    if (!/[\u0400-\u04FF]/.test(token)) {
      out.push(token);
      continue;
    }
    const known = RU_LINK_WORDS[token] ?? WORDS.find((w) => w.re.test(token))?.en;
    if (!known) return null;
    out.push(known);
  }
  return out.length > 0 ? out.join(" ") : null;
}

/** The bare stem, so that word endings do not matter when searching recognised text. */
export function wordStem(word: string): string {
  if (/[\u0400-\u04FF]/.test(word)) {
    for (let cut = 3; cut >= 1; cut--) {
      const stem = word.slice(0, -cut);
      if (stem.length >= 3 && new RegExp(`^${RU_ENDINGS}$`, "u").test(word.slice(-cut))) return stem;
    }
    return word;
  }
  return word.length > 4 ? word.replace(/(?:es|s)$/, "") : word;
}

/** Everyday things a photo is compared with, to tell a real match from a photo that weakly resembles everything. */
export const REFERENCE_CONCEPTS_EN = [
  "a person", "a man", "a woman", "a group of people", "a child", "a car", "a truck", "a bus", "a bicycle",
  "a motorcycle", "an airplane", "a boat", "a house", "an office building", "a city street", "a window", "a door",
  "a wall", "a floor", "a table", "a chair", "a computer", "a phone", "a television", "a book", "a paper document",
  "a receipt", "a sign with text", "a bottle", "a cup", "a box", "a bag", "clothes", "shoes", "a tool", "a machine",
  "a cable", "food", "fruit", "a cake", "a flower", "a tree", "grass", "a mountain", "a lake", "a beach", "the sky",
  "snow", "a cat", "a dog", "a bird", "a wild animal", "a fish", "a pattern or texture", "a drawing", "a logo",
  "a room interior", "a kitchen", "a shop", "a road",
];
export const REFERENCE_CONCEPTS_RU = [
  "человек", "мужчина", "женщина", "группа людей", "ребёнок", "автомобиль", "грузовик", "автобус", "велосипед",
  "мотоцикл", "самолёт", "лодка", "дом", "офисное здание", "городская улица", "окно", "дверь", "стена", "пол", "стол",
  "стул", "компьютер", "телефон", "телевизор", "книга", "бумажный документ", "чек", "вывеска", "бутылка", "чашка",
  "коробка", "сумка", "одежда", "обувь", "инструмент", "станок", "кабель", "еда", "фрукты", "торт", "цветок", "дерево",
  "трава", "гора", "озеро", "пляж", "небо", "снег", "кошка", "собака", "птица", "дикое животное", "рыба", "узор",
  "рисунок", "логотип", "комната", "кухня", "магазин", "дорога",
];

export const COLOURS = [
  "red", "blue", "green", "white", "black", "yellow", "orange", "grey", "brown", "pink", "purple", "silver",
];

/** Things that are easily mistaken for each other. The wanted one must beat the others. */
export const LOOKALIKES: Array<{ wanted: RegExp; others: string[] }> = [
  {
    wanted: /\b(?:solar|photovoltaic|pv)\b(?!.*\binverter\b)/,
    others: [
      "glass windows on a building", "a skylight window in a roof", "a glass roof", "a greenhouse",
      "a tiled roof", "a metal roof", "tiles", "a fence", "a computer keyboard", "a swimming pool",
    ],
  },
  { wanted: /\bskylights?\b|\bglass roof\b/, others: ["solar panels on a roof", "a greenhouse", "tiles"] },
  { wanted: /\b(?:trucks?|vans?|minibus|lorry)\b/, others: ["a passenger car", "a bus"] },
  { wanted: /\bcars?\b/, others: ["a bus", "a truck"] },
  { wanted: /\bforklift\b/, others: ["a passenger car", "a tractor", "an excavator"] },
  { wanted: /\b(?:excavator|bulldozer)\b/, others: ["a passenger car", "a forklift", "a truck"] },
];

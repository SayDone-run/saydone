/** Programs people open by voice, as they are said and as the system knows them on Mac, Windows and Linux. */
const APPS: Array<[RegExp, string | { darwin: string; win32: string; linux: string }]> = [
  [/^(?:telegram|телеграмм?)/iu, "Telegram"],
  [/^(?:whats ?app|ватс ?ап|вотс ?ап|вац ?ап)/iu, "WhatsApp"],
  [/^(?:signal|сигнал)(?!\p{L})/iu, "Signal"],
  [/^(?:viber|вайбер)/iu, "Viber"],
  [/^(?:discord|дискорд)/iu, "Discord"],
  [/^(?:slack|слак|слэк)(?!\p{L})/iu, "Slack"],
  [/^(?:zoom|зум)(?!\p{L})/iu, "Zoom"],
  [/^(?:spotify|спотифай)/iu, "Spotify"],
  [/^(?:notion|ноушен|ношен)/iu, "Notion"],
  [/^(?:figma|фигм)/iu, "Figma"],
  [/^(?:firefox|фаерфокс|файрфокс)/iu, "Firefox"],
  [/^(?:(?:google )?chrome|(?:гугл )?хром)(?!\p{L})/iu, { darwin: "Google Chrome", win32: "chrome", linux: "Chrome" }],
  [/^(?:(?:microsoft )?excel|эксел|ексел)/iu, { darwin: "Microsoft Excel", win32: "excel", linux: "Excel" }],
  [/^(?:(?:microsoft )?word|ворд)(?!\p{L})/iu, { darwin: "Microsoft Word", win32: "winword", linux: "Word" }],
  [/^(?:(?:microsoft )?outlook|аутлук|оутлук)/iu, { darwin: "Microsoft Outlook", win32: "outlook", linux: "Outlook" }],
];
const OPEN = /^(?:(?:ну|так|пожалуйста|слушай|please|hey|будь ласка)[ ,]+)*(?:открой(?:те)?|запусти(?:те)?|зайди(?:те)? в|відкрий(?:те)?|запустіть|зайди у|open(?: up)?|launch|start|öffne|ouvre|abre|apri|otwórz)[ ,]+(?:(?:мне|программу|приложение|мені|програму|the|my|app)[ ,]+)*(.+)$/isu;

/**
 * The one step that is safe while the person is still speaking: bringing up a program they asked to open.
 * Only when the phrase begins with it, so that "send this to Telegram" keeps the window that "this" is in.
 */
export function earlyApp(text: string, platform: NodeJS.Platform): string | null {
  const what = OPEN.exec(text.trim())?.[1];
  if (!what || /(?<!\p{L})(?:не|not|don't)(?!\p{L})/iu.test(text)) return null;
  const app = APPS.find(([said]) => said.test(what))?.[1];
  if (!app) return null;
  return typeof app === "string" ? app : app[platform === "darwin" || platform === "win32" ? platform : "linux"];
}

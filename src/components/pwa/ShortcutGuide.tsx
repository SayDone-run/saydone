"use client";

import { useState } from "react";
import type { Lang } from "@/lib/iphone-pwa/types";
import { SHORTCUT_PROMPT, SHORTCUT_URL, shortcutRequestBody } from "@/lib/iphone-pwa/shortcutRecipe";

type Step = string;

const RU_MIN: Step[] = [
  "Открой «Быстрые команды» → «+» → назови команду точно SayDone.",
  "Добавь «Если»: «Входные данные быстрой команды» «имеет любое значение»*. Внутри: «Текст»* с переменной «Входные данные быстрой команды». В ветке «Иначе»: «Диктовать текст»* (остановка: после паузы*). Дальше используй «Результат выполнения условия».",
  "«Если» результат «содержит» фот → «Сделать фото»* (предпросмотр выключи*) → «Сохранить в фотоальбом»*. Повтори «Если» для слова photo.",
  "«Если» результат «содержит» фонар (и flashlight) → «Настроить фонарик»* → «Переключить»*.",
  "«Если» результат «содержит» таймер (и timer) → «Получить числа из входных данных»* → «Запустить таймер»* на это число минут.",
  "Запуск: скажи «Привет, Siri, SayDone». Кнопка действия: Настройки → «Кнопка действия» → «Быстрая команда»*. Касание сзади: Настройки → «Универсальный доступ» → «Касание» → «Коснуться сзади»*.",
];
const EN_MIN: Step[] = [
  "Open Shortcuts → + → name it exactly SayDone.",
  "Add If: Shortcut Input has any value*. Inside: Text* with Shortcut Input. In Otherwise: Dictate Text* (Stop Listening: After Pause*). Use If Result below.",
  "If result contains photo → Take Photo* (Show Camera Preview off*) → Save to Photo Album*. Repeat for фот.",
  "If result contains flashlight (and фонар) → Set Flashlight* → Toggle*.",
  "If result contains timer (and таймер) → Get Numbers from Input* → Start Timer* for that many minutes.",
  "Run it: \"Hey Siri, SayDone\". Action button: Settings → Action Button → Shortcut*. Back Tap: Settings → Accessibility → Touch → Back Tap*.",
];
const RU_FULL: Step[] = [
  "В той же команде SayDone сверху добавь «Текст»* и вставь свой ключ Gemini. Переименуй переменную в Ключ. Ключ хранится только в этой команде.",
  "Ввод как в простой версии: «Если» есть входные данные → они, иначе «Диктовать текст»*.",
  "«Текст»*: вставь тело запроса (кнопка ниже) и замени слово ТЕКСТ на переменную «Результат выполнения условия». Если в речи есть кавычки, запрос может сломаться.",
  "«Получить содержимое URL»: URL (кнопка ниже), «Метод» POST, «Заголовки»: x-goog-api-key = Ключ и Content-Type = application/json, «Тело запроса» = «Файл»* → переменная «Текст» из шага 3.",
  "«Получить значение словаря» по ключу candidates.1.content.parts.1.text*. Если iOS не примет путь через точки, сделай цепочку: candidates → «Получить объект из списка» (первый) → content → parts → первый → text.",
  "«Получить словарь из входных данных»* → три раза «Получить значение словаря»: action (назови Действие), value (Значение), answer (Ответ).",
  "Ветки «Если» Действие «совпадает с»: photo_back / photo_front → «Сделать фото»* (задняя / передняя камера*, без предпросмотра*) → «Сохранить в фотоальбом»*; flashlight_on / flashlight_off → «Настроить фонарик»*; timer → «Запустить таймер»* (Значение минут); alarm → «Создать будильник»* (Значение); music_play / music_pause → «Воспроизвести/пауза»*; music_next → «Перейти к следующей дорожке»*; volume → «Установить громкость»*; brightness → «Установить яркость»*; directions → «Показать маршруты»* (Значение); nearby → «Открыть URL»* https://maps.apple.com/search?query=Значение; open_app → «Открыть приложение»*; reminder → «Добавить новое напоминание»*; note → «Создать заметку»*.",
  "call и message только с подтверждением: «Показать оповещение» (с кнопкой «Отменить»*) → «Позвонить»* / «Отправить сообщение» с включённым показом перед отправкой*.",
  "В конце: «Произнести текст»* с переменной Ответ (для unknown это и есть ответ).",
  "Важно: если поделишься этой командой, вместе с ней уйдёт твой ключ. Перед отправкой кому-то удали ключ из шага 1.",
];
const EN_FULL: Step[] = [
  "At the top of the same SayDone shortcut add Text* and paste your own Gemini key. Rename the variable to Key. The key lives only in this shortcut.",
  "Input as in the simple version: If there is Shortcut Input use it, otherwise Dictate Text*.",
  "Text*: paste the request body (button below) and replace the word ТЕКСТ with the If Result variable. Quotes inside the speech can break the request.",
  "Get Contents of URL: URL (button below), Method POST, Headers x-goog-api-key = Key and Content-Type = application/json, Request Body = File* → the Text from step 3.",
  "Get Dictionary Value for key candidates.1.content.parts.1.text*. If dotted paths are not accepted, chain: candidates → Get Item from List (first) → content → parts → first → text.",
  "Get Dictionary from Input* → Get Dictionary Value three times: action (Action), value (Value), answer (Answer).",
  "If Action is: photo_back / photo_front → Take Photo* (back / front camera*, no preview*) → Save to Photo Album*; flashlight_on / flashlight_off → Set Flashlight*; timer → Start Timer*; alarm → Create Alarm*; music_play / music_pause → Play/Pause*; music_next → Skip Forward*; volume → Set Volume*; brightness → Set Brightness*; directions → Show Directions*; nearby → Open URLs* https://maps.apple.com/search?query=Value; open_app → Open App*; reminder → Add New Reminder*; note → Create Note*.",
  "call and message always confirm: Show Alert (with Cancel*) → Call* / Send Message with Show When Run on*.",
  "Finally Speak Text* with Answer (for unknown that is the reply).",
  "Important: sharing this shortcut also shares your key. Remove the key from step 1 before sending it to anyone.",
];

function CopyField({ label, value, rows, lang }: { label: string; value: string; rows: number; lang: Lang }) {
  const [done, setDone] = useState(false);
  return (
    <div className="sd-pwa-field">
      <span className="sd-pwa-label">{label}</span>
      <textarea className="sd-pwa-input sd-pwa-copy" readOnly rows={rows} value={value} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className="sd-pwa-btn-secondary"
        onClick={() => {
          navigator.clipboard?.writeText(value).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          }).catch(() => setDone(false));
        }}
      >
        {done ? (lang === "ru" ? "Скопировано" : "Copied") : lang === "ru" ? "Копировать" : "Copy"}
      </button>
    </div>
  );
}

export function ShortcutGuide({ lang }: { lang: Lang }) {
  const ru = lang === "ru";
  return (
    <>
      <section className="sd-pwa-card">
        <h2 className="sd-pwa-card-title">{ru ? "Шаг 1. Простая команда SayDone без ключа" : "Step 1. Simple SayDone shortcut, no key"}</h2>
        <p className="sd-pwa-card-body">
          {ru
            ? "Фото, фонарик и таймер голосом через Siri, кнопку действия или касание сзади. Эта же команда принимает текст от приложения SayDone."
            : "Photo, flashlight and timer by voice via Siri, the Action button or Back Tap. The same shortcut also accepts text from the SayDone app."}
        </p>
        <ol className="sd-pwa-steps">{(ru ? RU_MIN : EN_MIN).map((s) => <li key={s}>{s}</li>)}</ol>
      </section>

      <section className="sd-pwa-card">
        <h2 className="sd-pwa-card-title">{ru ? "Шаг 2. Полная версия с Gemini" : "Step 2. Full version with Gemini"}</h2>
        <p className="sd-pwa-card-body">
          {ru
            ? "Понимает свободную речь и сам выбирает действие: фото, фонарик, таймер, будильник, музыка, громкость, яркость, маршрут, поиск рядом, приложения, напоминания, заметки. Звонки и сообщения только после подтверждения."
            : "Understands free speech and picks the action: photo, flashlight, timer, alarm, music, volume, brightness, directions, nearby search, apps, reminders, notes. Calls and messages only after confirmation."}
        </p>
        <ol className="sd-pwa-steps">{(ru ? RU_FULL : EN_FULL).map((s) => <li key={s}>{s}</li>)}</ol>
        <CopyField lang={lang} label={ru ? "URL для «Получить содержимое URL»" : "URL for Get Contents of URL"} value={SHORTCUT_URL} rows={3} />
        <CopyField lang={lang} label={ru ? "Тело запроса (замени ТЕКСТ на переменную)" : "Request body (replace ТЕКСТ with the variable)"} value={shortcutRequestBody()} rows={6} />
        <CopyField lang={lang} label={ru ? "Инструкция для модели (уже внутри тела)" : "Model prompt (already inside the body)"} value={SHORTCUT_PROMPT} rows={5} />
        <p className="sd-pwa-help">
          {ru
            ? "* Название действия не удалось сверить с русским руководством Apple; на экране iPhone оно может звучать чуть иначе. Без звёздочки: «Быстрые команды», «Если», «Иначе», «Конец условия», «совпадает с», «содержит», «Результат выполнения условия», «Получить содержимое URL», «Тело запроса», «Получить значение словаря», «Получить объект из списка», «Показать оповещение», «Отправить сообщение»."
            : "* Action name not checked against Apple's guide; the wording on your iPhone may differ slightly."}
        </p>
      </section>

      <section className="sd-pwa-card">
        <h2 className="sd-pwa-card-title">{ru ? "CarPlay и ограничения" : "CarPlay and limits"}</h2>
        <p className="sd-pwa-card-body">
          {ru
            ? "Своей иконки в CarPlay у веб-приложения нет. В машине запускай команду SayDone голосом через Siri. Готовый файл команды мы выложить не можем: iOS принимает только файлы, подписанные Apple с iPhone или Mac через iCloud. SayDone не может нажимать кнопки внутри других приложений и слушать в фоне."
            : "A web app gets no CarPlay icon. In the car, run the SayDone shortcut with Siri. We cannot publish a ready file: iOS only imports shortcuts signed by Apple from an iPhone or Mac via iCloud. SayDone cannot tap inside other apps or listen in the background."}
        </p>
      </section>
    </>
  );
}

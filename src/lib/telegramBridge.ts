/**
 * Слышит ли Telegram страницу (владелец 2026-12-28, снимок с iPhone: «кнопки сайт и инстаграм не кликабельны»).
 *
 * Мини-приложение открывает ссылки, просит номер и рисует «Назад» командами Telegram. С осени 2026 его приложения выполняют
 * команды, только пока адрес страницы тот же, что был у кнопки бота. Открыли старой кнопкой, а сервер переадресовал на новый
 * домен — страница работает и вход есть (подпись приходит в адресе), но команды пропадают молча: ни ошибки, ни ответа.
 *
 * Поэтому не верим, что Telegram рядом, а спрашиваем: размер окна и тему присылает любое его приложение. Ответа не было —
 * ссылки открываем обычной новой вкладкой (её Telegram открывает сам и без команд), номер подтверждаем в чате с ботом.
 * Ошибиться в эту сторону не страшно: новая вкладка работает и там, где Telegram просто ответил поздно.
 */
const ANSWERS = ['viewport_changed', 'theme_changed', 'safe_area_changed', 'content_safe_area_changed']

/** null — ещё не спрашивали (страница без скрипта Telegram): судить не о чем */
let answered: boolean | null = null

/**
 * Спросить Telegram — один раз при запуске. Слушаем сам мостик (WebView), а не события WebApp: «viewportChanged» скрипт
 * Telegram присылает и от себя, когда меняется размер окна.
 */
export function askTelegram(): void {
  const raw = window.Telegram?.WebView
  if (!raw?.onEvent || !raw.postEvent) return
  answered = false
  for (const event of ANSWERS) raw.onEvent(event, () => { answered = true })
  try {
    raw.postEvent('web_app_request_viewport')
    raw.postEvent('web_app_request_theme')
  } catch {
    // мостик сломан — ответа не будет, это и есть «не слышит»
  }
}

/** Команды Telegram дойдут. false — спросили, а ответа нет: всё, что умеет страница сама, делаем без него. */
export function telegramHears(): boolean {
  return answered !== false
}

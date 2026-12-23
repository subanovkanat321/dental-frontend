/**
 * «В этой вкладке Tish уже открыт»: tish.kg и вошедшему показывает сайт с кнопкой «Открыть Tish» (владелец, 2026-12-19),
 * но только пока приложение здесь не открывали. Отметку ставит само приложение, когда показалось (App), и переходы,
 * которые обещают открыть его: демо, регистрация клиники, приглашение, «Вернуться в Tish». Без неё обновление страницы
 * после входа на /login выбрасывало сотрудника на сайт. Личных данных нет; sessionStorage — на эту вкладку.
 */
const KEY = 'tish.appOpened'

export function rememberAppOpened() {
  try { sessionStorage.setItem(KEY, '1') } catch { /* приватный режим — вкладка просто спросит снова */ }
}

export function appWasOpened(): boolean {
  try { return sessionStorage.getItem(KEY) === '1' } catch { return false }
}

/** Перейти в приложение с другой страницы сайта — сразу в него, а не на главную сайта. */
export function openApp(go: (url: string) => void = (url) => window.location.assign(url)) {
  rememberAppOpened()
  go('/')
}

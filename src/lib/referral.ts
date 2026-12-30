import { signupLink } from './brand'
import { inAppBrowser } from './inAppBrowser'

/** Код ссылки-приглашения из адреса (?ref=…): латиница и цифры, иначе — нет. */
export function refFromUrl(search = window.location.search): string | null {
  const ref = new URLSearchParams(search).get('ref')?.trim().toLowerCase() ?? ''
  return /^[a-z2-9]{6,12}$/.test(ref) ? ref : null
}

/**
 * Метка канала регистрации из адреса: ?from=instagram (ссылка tish.kg/ig) или ?utm_source=… — латиница и цифры, до 16
 * знаков. Какие метки бывают, решает сервер (BookingChannel): незнакомую он просто не учтёт.
 */
export function signupFromUrl(search = window.location.search): string | null {
  const q = new URLSearchParams(search)
  const from = (q.get('from') ?? q.get('utm_source') ?? '').trim().toLowerCase()
  return /^[a-z0-9]{1,16}$/.test(from) ? from : null
}

/** Код личной ссылки из сообщения клинике (/start?k=…, V272): base64url, 16–32 знака, иначе — нет. */
export function inviteFromUrl(search = window.location.search): string | null {
  const k = new URLSearchParams(search).get('k')?.trim() ?? ''
  return /^[A-Za-z0-9_-]{16,32}$/.test(k) ? k : null
}

/**
 * Убрать код личной ссылки из адреса (остальные метки — ref, from — остаются): адрес с кодом не остаётся в истории
 * браузера, не уходит в Referer и в скриншоты. Только history.replaceState — без перезагрузки и без новой записи.
 */
export function dropInviteFromUrl(): void {
  const q = new URLSearchParams(window.location.search)
  if (!q.has('k')) return
  q.delete('k')
  const rest = q.toString()
  window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash)
}

/**
 * «Не нашли свою клинику? Создайте сами» с tish.kg/ig: /start?new=1&city=Ош — сразу форма (поиск человек уже прошёл на
 * /ig), город подставлен. Город — только буквы, пробел и дефис, до 40 знаков; иначе — нет.
 */
export function signupCityFromUrl(search = window.location.search): string | null {
  const city = new URLSearchParams(search).get('city')?.trim() ?? ''
  return /^[\p{L} -]{2,40}$/u.test(city) ? city : null
}

/** «Это ваша клиника?» с карточки каталога: /start?find=Улыбка — поиск «Найдите свою клинику» уже с её названием. */
export function findFromUrl(search = window.location.search): string {
  return (new URLSearchParams(search).get('find') ?? '').trim().slice(0, 100)
}

/** /start?new=1 — сразу форма «заполнить вручную», без шага «Найдите свою клинику». */
export function manualFromUrl(search = window.location.search): boolean {
  return new URLSearchParams(search).get('new') === '1'
}

/**
 * Пришли на сайт из Instagram (2026-12-11): в шапке профиля @tish.app.kg — просто tish.kg (владелец: главная ссылка —
 * только tish.kg, не /ig), поэтому метки в адресе нет. Узнаём по двум признакам: адрес, откуда перешли
 * (`document.referrer`: instagram.com, l.instagram.com — «прокладка» Instagram для внешних ссылок), или встроенный
 * браузер Instagram (в userAgent — «Instagram»; Threads не считаем, у него своё имя). Адрес страницы не меняем.
 */
export function cameFromInstagram(
  referrer: string = typeof document === 'undefined' ? '' : document.referrer,
  ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
): boolean {
  let host = ''
  try {
    host = referrer ? new URL(referrer).hostname.toLowerCase() : ''
  } catch {
    host = ''
  }
  return host === 'instagram.com' || host.endsWith('.instagram.com') || inAppBrowser(ua)?.app === 'Instagram'
}

/**
 * Ссылка регистрации с главной tish.kg: пришли из Instagram — `/start?from=instagram` (в «Платформа → Аналитика →
 * Откуда пришли клиники» — строкой Instagram), иначе — обычная метка места на главной.
 */
export function homeSignupLink(place: Parameters<typeof signupLink>[0]): string {
  return cameFromInstagram() ? '/start?from=instagram' : signupLink(place)
}

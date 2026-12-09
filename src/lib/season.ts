/**
 * Новогоднее оформление (2026-12-09): с 1 декабря по 10 января включительно, по Бишкеку (владелец 2026-12-09: «давай уже сейчас»). Та же чистая функция, что на
 * сервере (NewYearSeason.java): сезон наступает и кончается сам, без обновления. Клиника может выключить оформление для
 * всех (clinic.festiveOff, «О клинике»), сотрудник — только у себя («Я → Оформление», на этом устройстве).
 */

// Свой форматтер, а не lib/time.ts: файл нужен и лёгким страницам сайта; дата по Бишкеку — 'YYYY-MM-DD'
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' })

/** Сейчас сезон: весь декабрь или 1–10 января по Бишкеку. */
export function isNewYearSeason(now: Date = new Date()): boolean {
  const [, month, day] = DAY.format(now).split('-').map(Number)
  return month === 12 || (month === 1 && (day ?? 99) <= 10)
}

/** «С наступающим» в декабре сезона, «С Новым годом» в январе; вне сезона — null. Как строка бота (FestiveLine). */
export function newYearGreeting(now: Date = new Date()): string | null {
  if (!isNewYearSeason(now)) return null
  return DAY.format(now).slice(5, 7) === '12' ? 'С наступающим Новым годом!' : 'С Новым годом!'
}

/** Показывать оформление: сезон, клиника не выключила, сотрудник не скрыл у себя. */
export function festiveShown(clinicOff: boolean | null | undefined, now: Date = new Date()): boolean {
  return isNewYearSeason(now) && !clinicOff && !festiveHidden()
}

/** Снежинок на экран (lib/Festive.tsx): на телефоне меньше — батарея и слабый процессор. */
export const FLAKES = { phone: 10, desktop: 24 }

// Выбор устройства, как тема и размер текста (lib/theme.ts): удобство, а не данные пациента
const HIDDEN_KEY = 'dental.festiveHidden'
/** Событие окна: скрыли или вернули — уже открытое оформление обновляется сразу. */
export const FESTIVE_EVENT = 'dental-festive'

export function festiveHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === '1'
  } catch {
    return false
  }
}

export function setFestiveHidden(hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(HIDDEN_KEY, '1')
    else localStorage.removeItem(HIDDEN_KEY)
  } catch {
    // приватный режим: выбор продержится до перезагрузки
  }
  window.dispatchEvent(new Event(FESTIVE_EVENT))
}

/**
 * Новогодний значок приложения (Тишка в шапке): в сезон страница ссылается на manifest-ny.webmanifest (тот же id «/»,
 * другие иконки), favicon и apple-touch-icon. Android (Chrome) подхватывает новый значок установленного приложения сам
 * при очередной проверке манифеста (обычно в течение дня); iPhone значок уже установленного приложения не меняет — только
 * при новой установке. Вне сезона ссылки — обычные: значок вернётся сам. Ссылок нет (страница без манифеста) — ничего.
 */
export function applySeasonIcons(doc: Document = document, now: Date = new Date()): void {
  const ny = isNewYearSeason(now)
  const set = (selector: string, normal: string, festive: string) => {
    const link = doc.querySelector<HTMLLinkElement>(selector)
    if (link) link.setAttribute('href', ny ? festive : normal)
  }
  set('link[rel="manifest"]', '/manifest.webmanifest', '/manifest-ny.webmanifest')
  set('link[rel="icon"]', '/tishka-icon.svg', '/tishka-icon-ny.svg')
  set('link[rel="apple-touch-icon"]', '/apple-touch-icon.png', '/apple-touch-icon-ny.png')
}

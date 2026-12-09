/**
 * Новогоднее оформление (2026-12-09): с 20 декабря по 10 января включительно, по Бишкеку. Та же чистая функция, что на
 * сервере (NewYearSeason.java): сезон наступает и кончается сам, без обновления. Клиника может выключить оформление для
 * всех (clinic.festiveOff, «О клинике»), сотрудник — только у себя («Я → Оформление», на этом устройстве).
 */

// Свой форматтер, а не lib/time.ts: файл нужен и лёгким страницам сайта; дата по Бишкеку — 'YYYY-MM-DD'
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' })

/** Сейчас сезон: 20–31 декабря или 1–10 января по Бишкеку. */
export function isNewYearSeason(now: Date = new Date()): boolean {
  const [, month, day] = DAY.format(now).split('-').map(Number)
  return (month === 12 && (day ?? 0) >= 20) || (month === 1 && (day ?? 99) <= 10)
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

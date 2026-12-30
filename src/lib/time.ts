/** Время клиник — по Бишкеку (UTC+6, без перехода на летнее); в API — UTC ISO-8601. */
export const ZONE = 'Asia/Bishkek'

// Форматтеры — один раз на модуль: создавать Intl.DateTimeFormat дорого, а сетка дня зовёт их сотни раз
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE })
const TIME = new Intl.DateTimeFormat('ru-RU', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' })

/** Сегодня по Бишкеку: 'YYYY-MM-DD'. */
export function todayIn(now = new Date()): string {
  return DAY.format(now)
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** '2026-10-31T04:30:00Z' → '10:30' по Бишкеку. */
export function timeOf(instant: string): string {
  return TIME.format(new Date(instant))
}

/** День по Бишкеку: '2026-10-31T20:30:00Z' → '2026-11-01'. Единственный — не копировать в файлы. */
export function dateOf(instant: string): string {
  return DAY.format(new Date(instant))
}

/** Минуты от полуночи по Бишкеку: для места приёма в сетке дня. */
export function minutesOf(instant: string): number {
  const [h, m] = timeOf(instant).split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** «Сейчас» в минутах от полуночи по Бишкеку, вниз до 5 минут: поле времени с шагом 5 минут не примет 10:47. */
export function nowMinutes5(now = new Date()): number {
  return Math.floor(minutesOf(now.toISOString()) / 5) * 5
}

/** Запас «в прошлое» для записи сотрудником — как на сервере (AppointmentService.PAST_GRACE): «⚡ Сейчас» и пациент с порога. */
export const PAST_GRACE_MINUTES = 15

/**
 * Раньше какого времени нельзя записать или перенести на этот день (2026-11-30, ошибка «запись в прошлое»): сегодня —
 * «сейчас минус 15 минут» с округлением вниз до 5 минут, прошедший день — '24:00' (ничего нельзя), будущий — undefined.
 */
export function earliestTime(date: string, now = new Date()): string | undefined {
  const today = todayIn(now)
  if (date > today) return undefined
  if (date < today) return '24:00'
  const m = Math.max(0, Math.floor((minutesOf(now.toISOString()) - PAST_GRACE_MINUTES) / 5) * 5)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Начало раньше «сейчас минус 15 минут» — записать (перенести) сюда нельзя. */
export function startInPast(startAt: string, now = new Date()): boolean {
  return Date.parse(startAt) < now.getTime() - PAST_GRACE_MINUTES * 60_000
}

/** Время ещё не наступило — «Принял без записи» туда не добавить. */
export function notYet(startAt: string, now = new Date()): boolean {
  return Date.parse(startAt) > now.getTime()
}

/** Текст ошибки — тот же, что у сервера (422 у startAt). */
export const PAST_START_TEXT = 'Это время уже прошло — выберите время позже'

/**
 * Что подставить в «Другое время», пока поле пустое: сегодня — ближайшее к «сейчас» время, вверх до
 * шага (22:43 → 22:45), но не раньше начала работы врача; другой день — начало работы врача или 09:00.
 */
export function suggestTime(date: string, workStart?: string | null, step = 5, now = new Date()): string {
  const start = workStart ? workStart.slice(0, 5) : '09:00'
  if (date !== todayIn(now)) return start
  const up = Math.min(Math.ceil(minutesOf(now.toISOString()) / step) * step, 24 * 60 - step)
  const text = `${String(Math.floor(up / 60)).padStart(2, '0')}:${String(up % 60).padStart(2, '0')}`
  return workStart && text < start ? start : text
}

/**
 * Набранный текст → 'HH:MM' или null, пока время не полное: «9:30», «09:30», «0930». Неполное
 * («16:3», «163») родителю не отдаём — форма не дёргается на каждой цифре.
 */
export function parseTime(text: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim()) ?? /^(\d{2})(\d{2})$/.exec(text.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null
}

/** '09:00' или '09:00:00' → 540. */
export function minutesOfTime(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** «Пятница, 31 октября» — заголовок дня. */
export function dayTitle(date: string): string {
  const text = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(`${date}T00:00:00Z`))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** «Пт, 31 окт» — заголовок дня, когда в шапке тесно (рядом «Сводка дня», крупный текст). */
export function dayTitleShort(date: string): string {
  const text = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(`${date}T00:00:00Z`)).replace(/\./g, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const SHORT_DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

/** '2026-11-20' → «пт 20 нояб» — коротко, для кнопки «Записать · пт 20 нояб, 13:00». */
export function shortDay(date: string): string {
  return SHORT_DAY.format(new Date(`${date}T00:00:00Z`)).replace(/\./g, '').replace(',', '')
}

/**
 * Пустой день для пустого состояния: «На сегодня записей нет», «На завтра…», «На 12 ноября…»;
 * прошедший день — «Вчера записей не было», «3 ноября записей не было».
 */
export function emptyDayText(date: string, today = todayIn()): string {
  if (date === today) return 'На сегодня записей нет'
  if (date === addDays(today, 1)) return 'На завтра записей нет'
  if (date === addDays(today, -1)) return 'Вчера записей не было'
  const dayMonth = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(`${date}T00:00:00Z`))
  return date < today ? `${dayMonth} записей не было` : `На ${dayMonth} записей нет`
}

const SOM = new Intl.NumberFormat('ru-RU')

/** 12500 → «12 500» — без «сом»: когда слово рядом или в тексте перевода («до {n} сом», «{n} сомго чейин»). */
export function somNumber(som: number): string {
  return SOM.format(som)
}

/** 12500 → «12 500 сом». */
export function somText(som: number): string {
  return `${somNumber(som)} сом`
}

/** 996555123456 → +996 555 123 456, 77012345678 → +7 701 234 56 78 — правила стран в lib/phone.ts. */
export { formatPhone } from './phone'

/** '2026-10-31' + 630 минут по Бишкеку (UTC+6, без летнего времени) → ISO в UTC. */
export function slotInstant(date: string, minutes: number): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return new Date(`${date}T${hh}:${mm}:00+06:00`).toISOString()
}

/** '2026-11-20' → «пт, 20 нояб» — коротко, для шапки карточки приёма (рядом — врач «Айгерим С.»), без переноса. */
export function shortDayTitle(date: string): string {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(`${date}T00:00:00Z`)).replace(/\./g, '')
}

/** '2026-10-31T04:30:00Z' → «31 окт 2026» (или «31 окт, 10:30» с временем) — по Бишкеку. */
export function shortDate(instant: string, withTime = false): string {
  const d = new Date(instant)
  const date = new Intl.DateTimeFormat('ru-RU', { timeZone: ZONE, day: 'numeric', month: 'short', year: withTime ? undefined : 'numeric' })
    .format(d).replace(/\./g, '').replace(/ г$/, '')
  return withTime ? `${date}, ${timeOf(instant)}` : date
}

/** Как shortDate, но год — только если он не нынешний: «29 дек», а прошлогоднее — «29 дек 2025». */
export function briefDate(instant: string, today = todayIn()): string {
  const date = shortDate(instant)
  return date.endsWith(today.slice(0, 4)) ? date.slice(0, -5) : date
}

/** С понедельника этой недели или с 1-го числа месяца — до сегодня (по Бишкеку). */
export function periodOf(kind: 'day' | 'week' | 'month', today = todayIn()): { from: string; to: string } {
  if (kind === 'day') return { from: today, to: today }
  if (kind === 'month') return { from: `${today.slice(0, 8)}01`, to: today }
  return { from: weekStart(today), to: today }
}

/** Понедельник недели этого дня: '2026-11-05' (чт) → '2026-11-02'. */
export function weekStart(date: string): string {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7 // пн = 0
  return addDays(date, -weekday)
}

/** 'YYYY-MM' → с 1-го по последнее число месяца. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y!, m, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

/** «1–7 июн» или «29 июн – 5 июл» — подпись недели. */
export function weekLabel(weekStart: string): string {
  const end = addDays(weekStart, 6)
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', ...opts })
    .format(new Date(`${d}T00:00:00Z`)).replace('.', '')
  return weekStart.slice(0, 7) === end.slice(0, 7)
    ? `${fmt(weekStart, { day: 'numeric' })}–${fmt(end, { day: 'numeric', month: 'short' })}`
    : `${fmt(weekStart, { day: 'numeric', month: 'short' })} – ${fmt(end, { day: 'numeric', month: 'short' })}`
}

/**
 * Минуты от начала дня {@code date} по Бишкеку, внутри [0, 1440]: приём через полночь (23:30–00:30)
 * в сетке дня D кончается в 24:00, а в сетке D+1 начинается в 00:00. Конец ровно в полночь — 1440, а не 0.
 */
export function dayMinutes(instant: string, date: string): number {
  const minutes = (new Date(instant).getTime() - new Date(`${date}T00:00:00+06:00`).getTime()) / 60_000
  return Math.min(Math.max(Math.round(minutes), 0), 24 * 60)
}

/** Смена до утра следующего дня: конец не позже начала (кроме 00:00 — «до полуночи»). */
export function isNightShift(start?: string | null, end?: string | null): boolean {
  if (!start || !end) return false
  const e = minutesOfTime(end)
  return e !== 0 && e <= minutesOfTime(start)
}

/** Часы врача строкой: «09:00–18:00», ночная смена — «18:00–08:00 (ночь)». */
export function shiftText(start?: string | null, end?: string | null): string {
  if (!start || !end) return ''
  return `${start.slice(0, 5)}–${end.slice(0, 5)}${isNightShift(start, end) ? ' (ночь)' : ''}`
}

/**
 * Часы работы врача → часы для выбора времени (TimeInput `hours`): с часа начала по последний час, в
 * котором ещё идёт работа, оба включительно. 08:00–20:00 → 8…19; 08:00–20:30 → 8…20; до полуночи
 * (09:00–00:00) → 9…23; ночная смена 18:00–08:00 (V186) → from > to: 18…23 и 0…7. Часов нет — undefined.
 */
export function workHours(start?: string | null, end?: string | null): { from: number; to: number } | undefined {
  if (!start || !end) return undefined
  const s = minutesOfTime(start)
  const e = minutesOfTime(end)
  return { from: Math.floor(s / 60), to: (Math.ceil(e / 60) + 23) % 24 }
}

/** Месяц перед этим: '2026-01' → '2025-12'. */
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

/** Месяц после этого: '2026-12' → '2027-01'. */
export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

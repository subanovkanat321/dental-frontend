import type { Schemas } from '../api/client'
import { CHANNEL_LABELS } from '../lib/channels'
import { shortDate, somText } from '../lib/time'

export type ClinicCase = Schemas['ClinicCasesClinicCase']
export type CasePeriod = ClinicCase['period']

export const CASE_PERIODS: { value: CasePeriod; label: string; text: string }[] = [
  { value: 'MONTH', label: 'Месяц', text: 'За месяц' },
  { value: 'QUARTER', label: '3 месяца', text: 'За 3 месяца' },
  { value: 'ALL', label: 'С начала работы', text: 'С начала работы' },
]

/** «в Бишкеке» — тот же закрытый список городов, что у бэкенда (ClinicCities, PriceCities). */
const CITY_IN: Record<string, string> = {
  Бишкек: 'в Бишкеке', Ош: 'в Оше', 'Джалал-Абад': 'в Джалал-Абаде', Каракол: 'в Караколе', Токмок: 'в Токмоке',
  'Кара-Балта': 'в Кара-Балте', Нарын: 'в Нарыне', Талас: 'в Таласе', Баткен: 'в Баткене', 'Чолпон-Ата': 'в Чолпон-Ате',
  Кант: 'в Канте', Балыкчы: 'в Балыкчы', Узген: 'в Узгене', 'Кара-Суу': 'в Кара-Суу', 'Кызыл-Кия': 'в Кызыл-Кие',
  'Майлуу-Суу': 'в Майлуу-Суу', 'Таш-Кумыр': 'в Таш-Кумыре', 'Кара-Куль': 'в Кара-Куле', Сокулук: 'в Сокулуке',
  Беловодское: 'в Беловодском',
}

/** Название для отчёта: «Скрыть название» — «Стоматология в Бишкеке» (без города — просто «Стоматология»). */
export function caseName(c: Pick<ClinicCase, 'name' | 'city'>, hideName: boolean): string {
  if (!hideName) return c.name
  if (!c.city) return 'Стоматология'
  return `Стоматология ${CITY_IN[c.city] ?? `в г. ${c.city}`}`
}

/** Доля в процентах, целая; из нуля — null. */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}

function plural(n: number, one: string, few: string, many: string): string {
  const d10 = n % 10
  const d100 = n % 100
  if (d10 === 1 && d100 !== 11) return one
  if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) return few
  return many
}

export const newPatientsText = (n: number) => `${n} ${plural(n, 'новый пациент', 'новых пациента', 'новых пациентов')}`
export const visitsText = (n: number) => `${n} ${plural(n, 'приём', 'приёма', 'приёмов')}`
export const patientsText = (n: number) => `${n} ${plural(n, 'пациент', 'пациента', 'пациентов')}`

/** «1 сент 2026 – 1 дек 2026» — даты периода по Бишкеку. */
export function periodDates(c: Pick<ClinicCase, 'from' | 'to'>): string {
  const d = (day: string) => shortDate(`${day}T12:00:00Z`)
  return c.from === c.to ? d(c.from) : `${d(c.from)} – ${d(c.to)}`
}

export function periodText(p: CasePeriod): string {
  return CASE_PERIODS.find((x) => x.value === p)?.text ?? ''
}

/** Название канала без эмодзи — для печати и WhatsApp. */
export function channelName(channel: ClinicCase['fromTish']['channels'][number]['channel']): string {
  return CHANNEL_LABELS[channel].replace(/^[^\p{L}\p{N}]+/u, '')
}

/**
 * «Скопировать текстом» — 3–6 строк для WhatsApp: только итоговые цифры, без пациентов. Первая строка — главная:
 * «За 3 месяца через Tish: 48 новых пациентов, 112 приёмов, 386 000 сом выручки».
 */
export function caseText(c: ClinicCase, hideName: boolean): string {
  const t = c.fromTish
  const w = c.work
  const lines: string[] = []
  lines.push(`${caseName(c, hideName)} · ${periodText(c.period).toLowerCase()} (${periodDates(c)})`)
  lines.push(`${periodText(c.period)} через Tish: ${newPatientsText(t.newPatients)}, ${visitsText(t.visits)}, ${somText(t.revenueSom)} выручки.`)
  if (t.channels.length > 0) {
    lines.push(`Откуда: ${t.channels.slice(0, 4).map((ch) => `${channelName(ch.channel)} — ${ch.newPatients}`).join(', ')}.`)
  }
  if (w.appointments > 0) {
    lines.push(`Всего в расписании Tish: ${visitsText(w.appointments)}, состоялось ${w.visits}, сами записались онлайн — ${w.selfBooked}.`)
  }
  const reminded = share(w.remindedNoShow, w.reminded)
  const notReminded = share(w.notRemindedNoShow, w.notReminded)
  const confirmed = share(w.confirmed, w.reminded)
  if (reminded !== null && confirmed !== null) {
    lines.push(`Напоминания: не пришли ${reminded}%${notReminded !== null ? ` (без напоминания — ${notReminded}%)` : ''}, «Приду» ответили ${confirmed}%.`)
  }
  if (c.returned.patients > 0) {
    lines.push(`«Позвать снова» вернуло ${patientsText(c.returned.patients)} — ${somText(c.returned.revenueSom)}.`)
  }
  return lines.join('\n')
}

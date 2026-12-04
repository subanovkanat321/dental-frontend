import type { Schemas } from '../api/client'
import { somText, todayIn } from '../lib/time'

export { textMatches as nameMatches } from '../lib/search'

type Service = Schemas['ServiceTypeView']

/** Раздел услуги (V169 бэкенда) — фиксированный список; сервер присылает его у каждой услуги. */
export type ServiceGroup = NonNullable<Service['group']>

/** Разделы по порядку — так они идут в списках, чипах и выборе услуги: [код, по-русски, по-кыргызски]. */
export const SERVICE_GROUPS: readonly (readonly [ServiceGroup, string, string])[] = [
  ['EXAM', 'Осмотр и консультация', 'Кароо жана консультация'],
  ['HYGIENE', 'Профилактика и гигиена', 'Алдын алуу жана гигиена'],
  ['THERAPY', 'Терапия', 'Терапия'],
  ['SURGERY', 'Хирургия', 'Хирургия'],
  ['PROSTHETICS', 'Ортопедия', 'Ортопедия'],
  ['ORTHODONTICS', 'Ортодонтия', 'Ортодонтия'],
  ['IMPLANTS', 'Имплантация', 'Имплантация'],
  ['AESTHETICS', 'Эстетика', 'Эстетика'],
  ['KIDS', 'Детская стоматология', 'Балдар стоматологиясы'],
  ['XRAY', 'Рентген и диагностика', 'Рентген жана диагностика'],
  ['OTHER', 'Другое', 'Башка'],
]

/** Разделы по-английски — для записи на сайте на English (страницы для туристов и экспатов). */
const GROUPS_EN: Record<ServiceGroup, string> = {
  EXAM: 'Check-up & consultation', HYGIENE: 'Prevention & hygiene', THERAPY: 'Fillings & root canals', SURGERY: 'Oral surgery',
  PROSTHETICS: 'Crowns & dentures', ORTHODONTICS: 'Orthodontics', IMPLANTS: 'Implants', AESTHETICS: 'Cosmetic dentistry',
  KIDS: 'Children’s dentistry', XRAY: 'X-ray & diagnostics', OTHER: 'Other',
}

/** «THERAPY» → «Терапия» (ky — по-кыргызски, для самозаписи пациента). */
export function groupLabel(group: ServiceGroup | null | undefined, lang: 'ru' | 'ky' | 'en' = 'ru'): string {
  const row = SERVICE_GROUPS.find(([code]) => code === (group ?? 'OTHER')) ?? SERVICE_GROUPS[SERVICE_GROUPS.length - 1]!
  if (lang === 'en') return GROUPS_EN[row[0]]
  return lang === 'ky' ? row[2] : row[1]
}

/** «от 2 000 сом»; цены нет — null (пациентам не показываем). */
export function priceText(som?: number | null): string | null {
  return som == null ? null : `от ${somText(som)}`
}

/**
 * Услуги группами по разделу — в порядке {@link SERVICE_GROUPS}, пустых разделов нет. Внутри
 * группы — как пришли с сервера. Раздела нет (старый ответ) — «Другое».
 */
export function groupServices<S extends { group?: ServiceGroup }>(services: S[]): { group: ServiceGroup; items: S[] }[] {
  return SERVICE_GROUPS
    .map(([group]) => ({ group, items: services.filter((s) => (s.group ?? 'OTHER') === group) }))
    .filter((g) => g.items.length > 0)
}

/** «Профосмотр через»: варианты срока в месяцах — в карточке услуги и сроке клиники. */
export const RECALL_CHOICES = [1, 2, 3, 4, 6, 9, 12, 18, 24]

/** Варианты с текущим значением: срок, заданный не из списка (через API), не пропадёт. */
export function recallChoices(current?: number | null): number[] {
  return current == null || RECALL_CHOICES.includes(current) ? RECALL_CHOICES : [...RECALL_CHOICES, current].sort((a, b) => a - b)
}

/** 6 → «6 мес.» */
export function monthsText(months: number): string {
  return `${months} мес.`
}

/** «2026-10-03» → «3 октября» (год — если не текущий). Дата уже по Бишкеку — считает сервер. */
export function dueText(date: string, today = todayIn()): string {
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric' })
    .format(new Date(`${date}T00:00:00Z`)).replace(/ г\.?$/, '')
}

/** Длительность услуги — как принимает сервер (15–240 мин), шагом 5 минут; null — всё в порядке. */
export function durationError(value: string): string | null {
  const n = Number(value)
  if (value.trim() === '' || !Number.isInteger(n) || n < 15 || n > 240) return 'Длительность — от 15 до 240 минут'
  if (n % 5 !== 0) return 'Длительность — шагом 5 минут: например, 20, 25 или 45'
  return null
}

/** «За что цена» (V290) — готовые варианты; можно и свой текст (до 40 символов). Публично: «от 1 500 сом · за один зуб». */
export const PRICE_UNITS = ['за один зуб', 'за коронку', 'за челюсть', 'за посещение', 'за час', 'за один канал', 'за один имплант']

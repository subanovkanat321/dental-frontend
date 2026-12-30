import type { Schemas } from '../api/client'
import { addDays, todayIn } from '../lib/time'
import { dayLong } from '../patient/linkTexts'

/**
 * Общие слова заявки на приём в стоматологию не из Tish (V596 бэкенда): форма на карточке каталога, страница по ссылке /z и
 * карточка в «Моём кабинете» называют работу, день и час одинаково.
 */
export type RequestView = Schemas['ClinicRequestsView']
export type What = RequestView['what']
export type WishPart = RequestView['wishPart']
export type RequestLang = 'ru' | 'ky' | 'en'

export const WHATS: readonly What[] = ['PAIN', 'CHECKUP', 'HYGIENE', 'TREATMENT', 'PROSTHETICS', 'ORTHODONTICS', 'CHILD']
export const PARTS: readonly WishPart[] = ['ANY', 'MORNING', 'DAY', 'EVENING']

/** Часы, из которых выбирает пациент: расписания клиники мы не знаем, поэтому — обычный рабочий день, по часу. */
export const HOURS = Array.from({ length: 11 }, (_, i) => `${String(i + 9).padStart(2, '0')}:00`)

const WHAT: Record<RequestLang, Record<What, string>> = {
  ru: { PAIN: 'Болит зуб', CHECKUP: 'Осмотр', HYGIENE: 'Чистка', TREATMENT: 'Лечение', PROSTHETICS: 'Коронка или имплант', ORTHODONTICS: 'Брекеты', CHILD: 'Приём ребёнка' },
  ky: { PAIN: 'Тиш ооруп жатат', CHECKUP: 'Кароо', HYGIENE: 'Тазалоо', TREATMENT: 'Дарылоо', PROSTHETICS: 'Коронка же имплант', ORTHODONTICS: 'Брекет', CHILD: 'Баланы кабыл алуу' },
  en: { PAIN: 'Toothache', CHECKUP: 'Check-up', HYGIENE: 'Cleaning', TREATMENT: 'Treatment', PROSTHETICS: 'Crown or implant', ORTHODONTICS: 'Braces', CHILD: 'Child’s visit' },
}

const PART: Record<RequestLang, Record<WishPart, string>> = {
  ru: { ANY: 'любое время', MORNING: 'утром', DAY: 'днём', EVENING: 'вечером' },
  ky: { ANY: 'каалаган убакыт', MORNING: 'эртең менен', DAY: 'түштө', EVENING: 'кечинде' },
  en: { ANY: 'any time', MORNING: 'morning', DAY: 'afternoon', EVENING: 'evening' },
}

const NEAR: Record<RequestLang, { any: string; today: string; tomorrow: string; at: (time: string) => string }> = {
  ru: { any: 'любой день', today: 'сегодня', tomorrow: 'завтра', at: (time) => `в ${time}` },
  ky: { any: 'каалаган күн', today: 'бүгүн', tomorrow: 'эртең', at: (time) => `саат ${time}` },
  en: { any: 'any day', today: 'today', tomorrow: 'tomorrow', at: (time) => `at ${time}` },
}

export const whatText = (lang: RequestLang, what: What) => WHAT[lang][what]
export const partText = (lang: RequestLang, part: WishPart) => PART[lang][part]

/**
 * День посреди фразы: «сегодня, 30 декабря» — число нужно всегда: сообщение читают и на следующий день, «завтра» тогда уже
 * другой день.
 */
export function dayText(lang: RequestLang, date: string): string {
  const full = dayLong(lang, date)
  const today = todayIn()
  const near = date === today ? NEAR[lang].today : date === addDays(today, 1) ? NEAR[lang].tomorrow : null
  // Вместо дня недели: «Четверг, 31 декабря» и «Thursday 31 December» — он впереди, «31-декабрь, бейшемби» — позади
  if (near) return `${near}, ${lang === 'ky' ? full.split(', ')[0] : full.replace(/^\S+ /, '')}`
  return lang === 'en' ? full : full.charAt(0).toLowerCase() + full.slice(1)
}

/** «завтра, 31 декабря, в 15:00» · «любой день, утром». */
export function whenText(lang: RequestLang, date: string | null | undefined, time: string | null | undefined, part: WishPart = 'ANY'): string {
  return `${date ? dayText(lang, date) : NEAR[lang].any}, ${time ? NEAR[lang].at(time) : partText(lang, part)}`
}

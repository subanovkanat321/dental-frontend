import type { Schemas } from '../../api/client'
import { minutesOf } from '../../lib/time'
import { translator, type LinkLang } from '../linkPage'

type Day = Schemas['LabTeamViewsShift']

/** «Пришёл / Ушёл» (V586 бэкенда) — ru/ky. */
const TEXTS = {
  ru: { came: 'Я на работе', left: 'Ухожу', back: 'Вернуться', here: 'На работе с {t}', at: 'на месте с {t}', days: 'Когда был на работе', noLeft: 'уход не отмечен', hours: '{h} ч {m} мин', more: 'Ещё {n}' },
  ky: { came: 'Мен жумуштамын', left: 'Кетем', back: 'Кайтып келдим', here: '{t} тартып жумушта', at: '{t} тартып жумушта', days: 'Качан жумушта болгон', noLeft: 'кеткени белгиленген эмес', hours: '{h} саат {m} мүн', more: 'Дагы {n}' },
} satisfies Record<LinkLang, Record<string, string>>

export const shiftText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

/** «9 ч 5 мин»; уход не отмечен — так и пишем: выдумывать часы нельзя. */
export function dayLength(lang: LinkLang, d: Day): string {
  if (!d.leftAt) return shiftText(lang)('noLeft')
  const min = Math.max(0, Math.round((Date.parse(d.leftAt) - Date.parse(d.cameAt)) / 60_000))
  return shiftText(lang)('hours', { h: Math.floor(min / 60), m: min % 60 })
}

/** Минуты по Бишкеку → «9:05». */
export const clock = (instant: string) => {
  const m = minutesOf(instant)
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

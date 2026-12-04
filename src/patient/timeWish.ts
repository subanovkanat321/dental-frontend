import type { Schemas } from '../api/client'
import { dayLong, type WebLang as Lang, type T } from './i18n'

/** Часть дня заявки «Подберите мне время» (V289 бэкенда): утром 8–12, днём 12–16, вечером 16–20, любое время. */
export type DayPart = Schemas['BookingViewsTimeRequest']['part']

export const DAY_PARTS: readonly DayPart[] = ['MORNING', 'DAY', 'EVENING', 'ANY']

/** Что пациенту удобно: день (null — любой), часть дня и комментарий врачу. */
export type TimeWish = { date: string | null; part: DayPart; comment: string }

/** Сколько дней показываем чипами: дальше двух недель «подберите время» не просят — «любой день». */
export const DAYS = 14

/** Комментарий врачу — до 300 символов (сервер проверяет так же). */
export const COMMENT_MAX = 300

/** «утром (8–12)» — «эртең менен (8–12)». */
export function partText(t: T, part: DayPart): string {
  return t(`askPart_${part}`)
}

/** «Среда, 3 декабря, утром (8–12)» / «Любой день, любое время» — заявка в «Моих записях» и на экране «Отправлено». */
export function wishText(t: T, lang: Lang, date: string | null | undefined, part: DayPart): string {
  return `${date ? dayLong(lang, date) : t('askAnyDay')}, ${partText(t, part)}`
}


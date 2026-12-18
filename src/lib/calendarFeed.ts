import type { Schemas } from '../api/client'
import { isAssistant } from './roles'

type Me = Schemas['BookingViewsMe']

/** Кэш «какие ленты есть и включены» (/api/calendar-feed/overview): общий у «Календаря» и строки «Интеграций». */
export const CALENDAR_OVERVIEW_KEY = ['calendar-feed-overview']

/**
 * Пункт «Календарь в телефоне»: врачу — свои приёмы, руководителю и регистратуре — вся клиника (V490). Ассистенту — нет:
 * он видит только своих врачей. Точный ответ — у сервера (overview): врачу «независимого» кабинета «Вся клиника» нет.
 */
export function hasCalendarFeed(me: Me): boolean {
  return me.doctorId != null || (Boolean(me.admin || me.reception) && !isAssistant(me))
}

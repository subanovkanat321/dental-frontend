import type { Schemas } from '../api/client'
import { shiftText } from '../lib/time'
import { WEEK, type Weekday } from './texts'
import { offOnDate } from './workWeek'

type TimeOff = Schemas['TimeOffView']
type WeekDay = { weekday?: string; start?: string; end?: string }

/** Тон точки в строке «Персонала»: работает — зелёная, выходной — серая, отпуск и «график не задан» — оранжевая. */
export type TodayTone = 'ok' | 'off' | 'wait'
export type TodayStatus = { tone: TodayTone; text: string }

/** День недели даты 'YYYY-MM-DD' (дата уже по Бишкеку — считаем в UTC, чтобы не сдвинуло поясом браузера). */
export function weekdayOf(date: string): Weekday {
  const js = new Date(`${date}T00:00:00Z`).getUTCDay() // 0 — воскресенье
  return WEEK[(js + 6) % 7]![0]
}

/**
 * Статус человека на сегодня — одна строка под именем, как у DentApp: «Сегодня 09:00–18:00», «Сегодня выходной»,
 * «Сегодня: Отпуск» (выходной на даты из «Перерывов и выходных», только врачу — у сотрудников таких нет) или
 * «График не задан» (ни одного рабочего дня). Те же данные, что у колонки «Часы»: неделя (своя или клиники) и
 * еженедельные выходные; перерыв с временем («ушёл в 15:00») день не закрывает — не показываем.
 */
export function todayStatus({ days, weeklyOff = {}, timeOff, doctorId, date }: {
  days: WeekDay[] | undefined
  weeklyOff?: Partial<Record<Weekday, unknown>>
  timeOff?: TimeOff[]
  doctorId?: number | null
  date: string
}): TodayStatus {
  if (!days?.length) return { tone: 'wait', text: 'График не задан' }
  if (doctorId != null) {
    const off = offOnDate(timeOff, doctorId, date).find((t) => !t.startTime)
    if (off) return { tone: 'wait', text: `Сегодня: ${(off.title ?? '').trim() || 'выходной'}` }
  }
  const weekday = weekdayOf(date)
  const day = days.find((d) => d.weekday === weekday)
  if (!day || weeklyOff[weekday]) return { tone: 'off', text: 'Сегодня выходной' }
  return { tone: 'ok', text: `Сегодня ${shiftText(day.start, day.end)}` }
}

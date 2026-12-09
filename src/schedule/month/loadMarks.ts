import type { DayMark } from '../../layout/DateInput'
import { monthRange, addDays } from '../../lib/time'
import { monthStats } from './monthModel'
import { useMonthData } from './useMonth'

/**
 * Мини-календарь по загрузке (волна 1 по разбору конкурентов): календарь в шапке «Расписания» заливает дни месяца по
 * тому, сколько занято рабочего времени выбранных врачей, — как полоска в «Месяце», тем же расчётом (`monthStats`) и из
 * тех же запросов (кэш общий). month — открытый в календаре месяц; null — календарь закрыт, ничего не грузим.
 */
export function useLoadMarks(month: string | null, doctorIds: number[]): Record<string, DayMark> | undefined {
  const ok = month != null && /^\d{4}-\d{2}$/.test(month)
  const data = useMonthData(ok ? month : '1970-01', doctorIds, ok && doctorIds.length > 0)
  if (!ok || data.pending || !doctorIds.length) return undefined
  const { from, to } = monthRange(month)
  const days: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  const marks: Record<string, DayMark> = {}
  for (const [day, s] of monthStats(days, data.hours, data.appointments, data.timeOff)) {
    if (s.off && !s.count) continue
    if (s.load == null) continue
    const pct = Math.round(s.load * 100)
    marks[day] = { load: s.load, hint: `занято ${pct}%${s.count ? `, записей ${s.count}` : ''}` }
  }
  return marks
}

/** Свободные дни врача (точка) поверх загрузки (заливка): одна отметка на день, подсказки — через запятую. */
export function mergeMarks(load?: Record<string, DayMark>, free?: Record<string, DayMark>): Record<string, DayMark> | undefined {
  if (!load) return free
  if (!free) return load
  const out: Record<string, DayMark> = { ...load }
  for (const [day, f] of Object.entries(free)) {
    const l = out[day]
    out[day] = l ? { ...f, load: l.load, hint: [l.hint, f.hint].filter(Boolean).join(', ') } : f
  }
  return out
}

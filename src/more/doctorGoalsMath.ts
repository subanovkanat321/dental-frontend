import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { todayIn } from '../lib/time'

/** Расчёты «Целей врачей» без компонентов: сортировка, итог, строка-сводка и запрос таблицы клиники. */
type Row = Schemas['DoctorStatsRow']

export type GoalSort = 'goal' | 'visits' | 'new'

export const GOAL_SORTS: [GoalSort, string][] = [['goal', 'По % цели'], ['visits', 'По приёмам'], ['new', 'По новым']]

/** Порядок карточек: по % цели (кто ближе к цели — выше), по приёмам или по новым пациентам этого месяца. */
export function sortGoals(rows: Row[], sort: GoalSort): Row[] {
  const key = (r: Row) => (sort === 'goal' ? r.goalPercent : sort === 'visits' ? r.visits : r.newPatients)
  return [...rows].sort((a, b) => key(b) - key(a) || a.name.localeCompare(b.name, 'ru'))
}

/** Итог над карточками: сколько врачей, в среднем % цели, сколько уже выполнили (100%). */
export function goalsSummary(rows: Row[]): { count: number; average: number; reached: number } {
  const count = rows.length
  return {
    count,
    average: count ? Math.round(rows.reduce((s, r) => s + r.goalPercent, 0) / count) : 0,
    reached: rows.filter((r) => r.goalPercent >= 100).length,
  }
}

export const doctorsText = (n: number) => `${n} ${plural(n, 'врач', 'врача', 'врачей')}`

/** «3 врача · в среднем 72% цели» — строкой в «Моя клиника сегодня». */
export function summaryLine(rows: Row[]): string {
  const s = goalsSummary(rows)
  return `${doctorsText(s.count)} · в среднем ${s.average}% цели`
}

export function useClinicGoals(enabled: boolean) {
  return useQuery({
    queryKey: ['doctor-stats-clinic'],
    queryFn: () => unwrap(api.GET('/api/doctor-stats/clinic')),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  })
}


/**
 * Темп месяца: сколько % месяца прошло к сегодняшнему дню по Бишкеку (15 декабря — 48%). Прошедший месяц — 100%.
 * На полосах — метка «где надо быть сегодня», у карточки — «в темпе / ниже темпа».
 */
export function monthPace(month: string, today = todayIn()): number {
  if (!today.startsWith(month)) return today > month ? 100 : 0
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Math.round((d / days) * 100)
}

/** Сколько дней осталось в месяце, вместе с сегодняшним (25 декабря — 7). Месяц прошёл или ещё не начался — 0. */
export function daysLeft(month: string, today = todayIn()): number {
  if (!today.startsWith(month)) return 0
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate() - d + 1
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']

/** «2026-12» → «Декабрь». */
export const monthName = (month: string): string => MONTHS[Number(month.slice(5, 7)) - 1] ?? month

export type MetricState = 'done' | 'ontrack' | 'behind'

/**
 * Одна цель врача словами: выполнена; идёт в темпе; отстаёт. Отстаёт — когда до темпа не хватает хотя бы одного целого
 * приёма или пациента и больше 10 пунктов: разница в долю человека — не отставание.
 */
export function metricState(done: number, target: number, percent: number, pace: number): MetricState {
  if (percent >= 100) return 'done'
  return pace > 0 && percent < pace - 10 && done < Math.floor((target * pace) / 100) ? 'behind' : 'ontrack'
}

/** Подпись под целью: сколько осталось и по сколько в день — это понятнее, чем проценты. */
export function metricHint(done: number, target: number, days: number): string {
  const left = target - done
  if (left < 0) return `Цель выполнена, +${-left} сверху`
  if (left === 0) return 'Цель выполнена'
  if (days <= 0) return `Осталось ${left}`
  const perDay = left / days
  return perDay < 1 ? `Осталось ${left} за ${days} ${plural(days, 'день', 'дня', 'дней')}` : `Осталось ${left}, это по ${Math.ceil(perDay)} в день`
}

export type GoalState = 'done' | 'ontrack' | 'behind'

/** Выполнил — «done»; не дальше 10 пунктов от темпа месяца — «ontrack»; иначе «behind» (без красного: не стыдим). */
export function goalState(percent: number, pace: number): GoalState {
  if (percent >= 100) return 'done'
  return percent >= pace - 10 ? 'ontrack' : 'behind'
}

export const GOAL_STATE_TEXT: Record<GoalState, string> = { done: 'Цель выполнена', ontrack: 'Идёт в темпе', behind: 'Ниже темпа месяца' }

/** «АС» из «Айгерим Садыкова», «Д» из «Дастан». */
export function initials(name: string): string {
  return name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('')
}

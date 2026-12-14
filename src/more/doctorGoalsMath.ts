import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'

/** Расчёты «Целей врачей» без компонентов: сортировка, итог, строка-сводка и запрос таблицы клиники. */
type Row = Schemas['DoctorStatsRow']

export type GoalSort = 'goal' | 'visits' | 'new'

export const GOAL_SORTS: [GoalSort, string][] = [['goal', 'По % цели'], ['visits', 'По приёмам'], ['new', 'По новым пациентам']]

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


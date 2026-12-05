import type { Schemas } from '../api/client'

type Summary = Schemas['RatingSummary']

/** С скольких символов жалоба сворачивается в две строки (короче — помещается и так). */
export const LONG_COMPLAINT = 110

/** Сколько оценок 1–3 ★ — жалобы: из сводки оценок (RatingSummary). */
export function lowCount(r: Summary): number {
  return (r.byStars ?? []).slice(0, 3).reduce((s, n) => s + n, 0)
}

/** «4,3» — средняя оценка, как в «Оценках». */
export function averageText(r: Summary): string {
  return r.average == null ? '—' : String(r.average).replace('.', ',')
}

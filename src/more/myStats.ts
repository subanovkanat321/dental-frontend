import { plural } from '../lib/plural'

/**
 * «Мои цифры» врача — чистые расчёты без React (тестируются отдельно): вехи («100 приёмов», «50 пациентов»,
 * «первая пятёрка») и следующая цель-веха, подписи целей месяца от Tish.
 */

/** Вехи по приёмам «Состоялся» за всё время. */
export const VISIT_STEPS = [10, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000]

/** Вехи по пациентам за всё время. */
export const PATIENT_STEPS = [10, 25, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000]

export type Badge = { key: string; icon: string; title: string }

/** Следующая веха: «до 200 приёмов — 37». null — все пройдены. */
export type NextStep = { title: string; left: number; percent: number }

export const visitsText = (n: number) => `${n} ${plural(n, 'приём', 'приёма', 'приёмов')}`
export const patientsText = (n: number) => `${n} ${plural(n, 'пациент', 'пациента', 'пациентов')}`

/** Пройденные вехи (последние три по каждому ряду — самые крупные), от крупных к мелким. */
export function badges(s: { visits: number; patients: number; fiveStars: number; reviews: number }): Badge[] {
  const out: Badge[] = []
  const v = VISIT_STEPS.filter((n) => s.visits >= n)
  const p = PATIENT_STEPS.filter((n) => s.patients >= n)
  if (v.length) out.push({ key: `v${v.at(-1)}`, icon: '🏅', title: visitsText(v.at(-1)!) })
  if (p.length) out.push({ key: `p${p.at(-1)}`, icon: '🧑‍🤝‍🧑', title: patientsText(p.at(-1)!) })
  if (s.fiveStars >= 1) out.push({ key: 'five', icon: '⭐', title: s.fiveStars === 1 ? 'Первая пятёрка' : `${s.fiveStars} ${plural(s.fiveStars, 'пятёрка', 'пятёрки', 'пятёрок')}` })
  if (s.reviews >= 10) out.push({ key: 'reviews', icon: '💬', title: `${s.reviews} ${plural(s.reviews, 'оценка', 'оценки', 'оценок')}` })
  return out
}

/** Ближайшая веха по приёмам и по пациентам — та, до которой ближе в процентах. */
export function nextStep(s: { visits: number; patients: number }): NextStep | null {
  const make = (value: number, steps: number[], text: (n: number) => string): NextStep | null => {
    const next = steps.find((n) => n > value)
    if (next == null) return null
    const prev = [...steps].reverse().find((n) => n <= value) ?? 0
    return { title: text(next), left: next - value, percent: Math.floor(((value - prev) * 100) / (next - prev)) }
  }
  const options = [make(s.visits, VISIT_STEPS, visitsText), make(s.patients, PATIENT_STEPS, patientsText)].filter((x): x is NextStep => x != null)
  if (!options.length) return null
  return options.reduce((a, b) => (b.percent > a.percent ? b : a))
}

export type GoalKind = 'VISITS' | 'NEW_PATIENTS' | 'PATIENTS'

export const GOAL_TITLE: Record<GoalKind, string> = {
  PATIENTS: 'Пациентов всего — к концу месяца',
  VISITS: 'Приёмов в этом месяце',
  NEW_PATIENTS: 'Новых пациентов в этом месяце',
}

/** Откуда цель — одной строкой: «на 20% больше вашего среднего (10 в месяц)». */
export function goalBasis(basis: string, average: number | null | undefined, kind: GoalKind): string {
  const per = kind === 'PATIENTS' ? 'новых в месяц' : 'в месяц'
  if (basis === 'STARTER') return 'стартовая цель: истории пока мало'
  if (basis === 'LAST_MONTH') return 'не меньше, чем в прошлом месяце'
  return `на 20% больше вашего среднего${average != null ? ` (${average} ${per})` : ''}`
}

/** Фраза в капсуле цели: «Осталось 45 · по 2 в день» / «Цель выполнена 🎉» — теми же словами, что у руководителя. */
export function goalLeft(target: number, done: number, perDay: number | null | undefined): string {
  const left = target - done
  if (left <= 0) return 'Цель выполнена 🎉'
  return `Осталось ${left}${perDay ? ` · по ${perDay} в день` : ''}`
}

/** «вы в тройке по новым пациентам этого месяца» — только хорошее. */
export function rankText(r: { metric: string; place: number } | null | undefined): string | null {
  if (!r) return null
  const what = r.metric === 'NEW_PATIENTS' ? 'по новым пациентам' : 'по приёмам'
  return r.place === 1 ? `🏆 1-е место в клинике ${what} в этом месяце` : `🥉 Вы в тройке лучших в клинике ${what} в этом месяце`
}

const WEEKDAYS = ['', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье']

export const weekdayName = (d: number | null | undefined) => (d ? WEEKDAYS[d] ?? null : null)

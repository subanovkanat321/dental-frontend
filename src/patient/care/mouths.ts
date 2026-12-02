import type { Schemas } from '../../api/client'
import type { ToothState } from '../../medical/toothStates'

type Smile = Schemas['MySmileView']
export type Plan = Schemas['PlanOffersPatientPlan']
export type PlanTooth = NonNullable<NonNullable<Plan['chart']>['teeth']>[number]

/** Что было с зубом на одном визите. */
export type ToothEvent = { at: string; state: ToothState; service?: string; doctor?: string; clinic?: string }

/** Чьи зубы: свои (key 'self') или родственника без своего Telegram — как в «Моей улыбке». */
export type Mouth = {
  key: string
  name: string | null
  /** зуб → визиты с ним, новые первыми */
  history: Map<number, ToothEvent[]>
  /** последний план этого человека (планы приходят новыми первыми) */
  plan?: Plan
}

const STATES: readonly ToothState[] = ['HEALTHY', 'CARIES', 'TREATING', 'FILLING', 'CROWN', 'IMPLANT', 'MISSING']
export const asState = (s?: string | null): ToothState | null => (STATES.includes(s as ToothState) ? (s as ToothState) : null)
const keyOf = (name?: string | null) => (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * Зубы по людям из ответов «Моей улыбки» (зубы визитов — сервер отдаёт только номер и состояние, без заметок врача) и
 * планов лечения (зубы плана и их состояние с карты сейчас). Ничего не хранит и не досчитывает сверх показа.
 */
export function mouthsOf(smile: Smile | undefined, plans: Plan[] | undefined): Mouth[] {
  const byKey = new Map<string, Mouth>()
  const mouth = (self: boolean, name?: string | null) => {
    const key = self ? 'self' : keyOf(name)
    let m = byKey.get(key)
    if (!m) {
      m = { key, name: self ? null : (name ?? '').trim(), history: new Map() }
      byKey.set(key, m)
    }
    return m
  }
  for (const c of smile?.clinics ?? []) {
    for (const v of c.visits ?? []) {
      if (!v.teeth?.length || !v.startAt) continue
      const m = mouth(v.self, v.patientName)
      for (const tooth of v.teeth) {
        const state = asState(tooth.state)
        if (!state) continue
        const list = m.history.get(tooth.number) ?? []
        list.push({ at: v.startAt, state, service: v.serviceName, doctor: v.doctorName, clinic: c.name })
        m.history.set(tooth.number, list)
      }
    }
  }
  for (const m of byKey.values()) for (const list of m.history.values()) list.sort((a, b) => b.at.localeCompare(a.at))
  for (const p of plans ?? []) {
    if (!p.chart?.teeth?.length) continue
    const m = mouth(!p.forName, p.forName)
    m.plan ??= p
  }
  // Свои — первыми, дальше родственники по имени
  return [...byKey.values()].sort((a, b) => (a.key === 'self' ? -1 : b.key === 'self' ? 1 : (a.name ?? '').localeCompare(b.name ?? '')))
}

/** Состояние зуба сейчас: с карты плана (она свежее), иначе с последнего визита. */
export function stateNow(m: Mouth, n: number, planTeeth: Map<number, PlanTooth>): ToothState | null {
  return asState(planTeeth.get(n)?.state) ?? m.history.get(n)?.[0]?.state ?? null
}

/** Есть хоть что показать — зубы с историей или в плане. */
export const hasTeeth = (m: Mouth) => m.history.size > 0 || (m.plan?.chart?.teeth?.length ?? 0) > 0


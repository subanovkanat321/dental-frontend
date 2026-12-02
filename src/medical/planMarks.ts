import type { Schemas } from '../api/client'

export type Step = Schemas['TreatmentStepView']
type Tooth = Schemas['ToothView']

/**
 * Квадрат плана в уголке зуба: есть невыполненные этапы — «по плану»; часть этапов этого зуба уже сделана или зуб
 * «лечится» — «в процессе». Всё выполнено или этапов нет — без квадрата.
 */
export function planMarks(plan: readonly Step[] | undefined, teeth: readonly Tooth[] | undefined): Map<number, 'planned' | 'progress'> {
  const byTooth = new Map<number, { left: number; done: number }>()
  for (const s of plan ?? []) {
    if (s.tooth == null) continue
    const c = byTooth.get(s.tooth) ?? { left: 0, done: 0 }
    if (s.doneAt) c.done++
    else c.left++
    byTooth.set(s.tooth, c)
  }
  const treating = new Set((teeth ?? []).filter((t) => t.state === 'TREATING').map((t) => t.number))
  const out = new Map<number, 'planned' | 'progress'>()
  for (const [n, c] of byTooth) {
    if (c.left > 0) out.set(n, c.done > 0 || treating.has(n) ? 'progress' : 'planned')
  }
  return out
}

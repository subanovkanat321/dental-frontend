import { useMemo } from 'react'

import type { Dentition } from '../medical/dentition'
import type { PlanFormulaTexts, PlanTooth } from '../medical/PlanFormula'
import { PlanWorkLegend } from '../medical/PlanWorkLegend'
import { ToothArch, type ArchInfo } from '../medical/ToothArch'
import { ToothLegendItem } from '../medical/ToothGlyph'
import type { ToothWork } from '../medical/planKinds'
import type { ToothState } from '../medical/toothStates'
import './planArchChart.css'

/**
 * Зубная формула плана «челюстью» (2026-12-22, слово владельца: «зубы из анатомии, чуть похоже на челюсть, но чтобы
 * все зубы были видны, чтобы выглядело вау»): верхняя и нижняя дуги рядом, зубы — картинки из 3D-атласа жевательной
 * поверхностью (тот же рисунок, что «Дуга» в приложении), под ними десна и нёбо; зуб плана — в рамке с номером этапа и
 * тем, каким станет. Ряды зубов (PlanFormula) остаются запасным видом, если картинки зубов не загрузились.
 * Только просмотр: ничего не нажимается, подсказок «нажмите» нет. Печатается как есть (цвета — printColorAdjust).
 */
export function PlanArchChart({ dentition, teeth, planned, texts, work, stages }: {
  dentition: Dentition
  teeth: readonly PlanTooth[]
  planned: ReadonlySet<number>
  texts: PlanFormulaTexts
  work?: ReadonlyMap<number, ToothWork>
  /** Номер этапа у зуба: «1», «2»; нет — только рамка плана */
  stages?: ReadonlyMap<number, number>
}) {
  const byNumber = useMemo(() => new Map(teeth.map((t) => [t.number, t])), [teeth])
  const charted = useMemo(() => teeth.map((t) => ({ number: t.number, state: t.state ?? undefined })), [teeth])
  const used = [...new Set(teeth.filter((t) => !work?.has(t.number)).map((t) => t.state).filter((s): s is ToothState => !!s && s !== 'HEALTHY'))]
  const info = (n: number): ArchInfo => {
    const t = byNumber.get(n)
    const inPlan = planned.has(n)
    const state = t?.state ?? 'HEALTHY'
    const label = [String(n), state !== 'HEALTHY' ? texts.state(state) : null, inPlan ? (texts.plannedLabel ?? texts.planned) : null, texts.extra?.(n) ?? null]
      .filter(Boolean).join(' · ')
    return {
      state, surfaces: t?.surfaces ?? undefined, endo: t?.endo, label, title: label,
      count: stages?.get(n), highlight: inPlan, work: work?.get(n),
      plan: inPlan && !work?.has(n) && stages?.get(n) == null ? 'planned' : null,
      disabled: true,
    }
  }
  return (
    <section className="plan-chart plan-arch-chart" aria-label={texts.title}>
      <div className="plan-arch-pair">
        {(['upper', 'lower'] as const).map((jaw, i) => (
          <ToothArch key={jaw} dentition={dentition} teeth={charted} info={info} picked={[]} multi={false} onTap={() => {}} jawLock={jaw}
            jawLabels={texts.jaws ?? ['Верхняя челюсть', 'Нижняя челюсть']} texts={{
              jaw: texts.title, upper: texts.jaws?.[0] ?? 'Верхняя', lower: texts.jaws?.[1] ?? 'Нижняя', both: '', hint: '',
              right: i === 0 ? 'ПРАВАЯ' : 'ПРАВАЯ', left: 'ЛЕВАЯ',
            }} />
        ))}
      </div>
      <p className="plan-chart-legend">
        {used.map((s) => <ToothLegendItem key={s} state={s} label={texts.state(s)} />)}
        {planned.size > 0 && !work && <span className="plan-chart-key"><span className="plan-chart-box" aria-hidden="true" /> {texts.planned}</span>}
      </p>
      {work && <PlanWorkLegend work={work} texts={texts.work} />}
    </section>
  )
}

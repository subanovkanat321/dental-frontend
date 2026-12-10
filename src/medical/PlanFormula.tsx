import type { Dentition } from './dentition'
import { ToothFormula } from './ToothFormula'
import { ToothFigure, ToothLegendItem } from './ToothGlyph'
import type { PlanWorkTexts, ToothWork } from './planKinds'
import { PlanWorkLegend } from './PlanWorkLegend'
import type { Surface, ToothEndo, ToothState } from './toothStates'

/** Зуб на рисунке плана: номер, состояние с карты и поверхности. */
export type PlanTooth = { number: number; state?: ToothState | null; surfaces?: readonly Surface[] | null; endo?: ToothEndo | null }

/** Подписи: печатный лист — по-русски из карты зубов, план пациента — из его i18n (ru/ky). */
export type PlanFormulaTexts = {
  /** Состояние для легенды и скринридера: «Кариес», «нет зуба»… */
  state: (s: ToothState) => string
  /** Подпись блока для скринридера */
  title: string
  /** «в плане лечения» — легенда; plannedLabel — то же у зуба для скринридера (на листе короче: «в плане») */
  planned: string
  plannedLabel?: string
  jaws?: readonly [string, string]
  /** Каналы (V296) в легенде: «Пульпа удалена», «Каналы запломбированы»; нет — каналы рисуются без легенды */
  endo?: (e: Exclude<ToothEndo, 'NONE'>) => string
  /** Подпись зуба для скринридера сверх номера и состояния: этапы плана */
  extra?: (n: number) => string | null
  /** Легенда работы по плану (пациенту — ru/ky); нет — по-русски */
  work?: PlanWorkTexts
}

/**
 * Зубная формула плана лечения: обе челюсти рисунком из карты зубов (раскладка {@link ToothFormula}: как смотрит врач,
 * молочные — на местах преемников), состояние цветом, зуб с несделанным этапом — в пунктирной рамке, внизу легенда.
 * Один рисунок на печатном листе («🖨 План лечения», print/PlanChart) и у пациента (patient/PlanView: страница /plan и
 * Mini App) — размеры и цвета задаёт CSS места (.print-sheet .plan-chart и .plan-view .plan-chart).
 *
 * @param teeth зубы, которые рисовать со своим состоянием; остальные — здоровыми
 * @param chartTeeth что отмечено на карте — сменному прикусу решить, где ещё молочный; по умолчанию {@code teeth}
 * @param onSelect есть — зубы в рамке становятся кнопками (план пациента: нажал — подсветить этапы)
 * @param selectable какие ещё зубы — кнопки, кроме зубов в рамке («Мои зубы» пациента: у зуба есть история визитов)
 * @param work работа по плану по зубам (planKinds): есть — зуб рисуется «каким станет» (план красным, сделанное с ✓),
 *   легенда — виды работы вместо «в плане лечения»
 */
export function PlanFormula({ dentition, teeth, chartTeeth = teeth, planned, texts, selected, onSelect, selectable, className = '', work }: {
  dentition: Dentition
  teeth: readonly PlanTooth[]
  chartTeeth?: readonly PlanTooth[]
  planned: ReadonlySet<number>
  texts: PlanFormulaTexts
  selected?: number | null
  onSelect?: (n: number) => void
  selectable?: ReadonlySet<number>
  className?: string
  work?: ReadonlyMap<number, ToothWork>
}) {
  const byNumber = new Map(teeth.map((t) => [t.number, t]))
  // Состояния в легенде — у зубов, нарисованных «как есть»: зуб плана нарисован по лечению, его объясняет легенда работы
  const used = [...new Set(teeth.filter((t) => !work?.has(t.number)).map((t) => t.state).filter((s): s is ToothState => !!s && s !== 'HEALTHY'))]
  const charted = chartTeeth.map((t) => ({ number: t.number, state: t.state ?? undefined }))
  return (
    <section className={`plan-chart ${className}`.trim()} aria-label={texts.title}>
      <ToothFormula className="plan-chart-formula" dentition={dentition} teeth={charted} jawLabels={texts.jaws} render={(n) => {
        const t = byNumber.get(n)
        const state = t?.state ?? 'HEALTHY'
        const inPlan = planned.has(n)
        const label = [String(n), state !== 'HEALTHY' ? texts.state(state) : null, inPlan ? (texts.plannedLabel ?? texts.planned) : null, texts.extra?.(n) ?? null]
          .filter(Boolean).join(' · ')
        const cls = `tooth plan-chart-tooth${inPlan ? ' planned' : ''}${selected === n ? ' selected' : ''}`
        const figure = <ToothFigure number={n} state={t?.state ?? undefined} surfaces={t?.surfaces ?? undefined} endo={t?.endo} work={work?.get(n)} />
        return onSelect && (inPlan || selectable?.has(n)) ? (
          <button key={n} type="button" className={cls} data-state={state} aria-label={label} aria-pressed={selected === n}
            onClick={() => onSelect(n)}>{figure}</button>
        ) : (
          <span key={n} className={cls} data-state={state} aria-label={label}>{figure}</span>
        )
      }} />
      <p className="plan-chart-legend">
        {used.map((s) => <ToothLegendItem key={s} state={s} label={texts.state(s)} />)}
        {texts.endo && (['PULP_REMOVED', 'CANALS_FILLED'] as const).filter((e) => teeth.some((t) => t.endo === e)).map((e) => (
          <ToothLegendItem key={e} state="HEALTHY" endo={e} label={texts.endo!(e)} />
        ))}
        {planned.size > 0 && !work && <span className="plan-chart-key"><span className="plan-chart-box" aria-hidden="true" /> {texts.planned}</span>}
      </p>
      {work && <PlanWorkLegend work={work} texts={texts.work} />}
    </section>
  )
}

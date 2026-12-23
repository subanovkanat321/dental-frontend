import { useMemo, type CSSProperties } from 'react'

import { toothAt, LOWER_ROW, UPPER_ROW, type Dentition } from '../medical/dentition'
import type { PlanFormulaTexts, PlanTooth } from '../medical/PlanFormula'
import { PlanWorkLegend } from '../medical/PlanWorkLegend'
import { ToothGlyph, ToothLegendItem } from '../medical/ToothGlyph'
import type { ToothWork } from '../medical/planKinds'
import type { ToothState } from '../medical/toothStates'
import './planPanoChart.css'

/**
 * Зубная формула плана «как на панораме» (2026-12-22, пример владельца — отчёт Diagnocat): все зубы анатомические,
 * корнями наружу, спереди, верхний ряд над нижним на одной плавной линии смыкания — по краям она поднимается, у резцов
 * опущена; зубы чуть веером по дуге. Состояние — на самом зубе (кариес, пломба, коронка, имплант, «лечится»), зуб
 * плана — в рамке с номером этапа и «каким станет». Под корнями — мягкая десна. Рисунок зубов — тот же 3D-атлас,
 * что у рядов (ToothGlyph), только положение — по дуге. Только просмотр.
 */

/** Ширина зуба и шаг по дуге, % ширины рисунка: 16 зубов в ряд помещаются с запасом. */
const STEP = 5.9
const WIDTH = 5.5
/** Высота рисунка, % его ширины: два ряда зубов с линией смыкания и номерами. */
const ASPECT = 0.37
/** Зуб 40 × 72: высота в процентах высоты рисунка. */
const TOOTH_H = ((WIDTH * 72) / 40 / ASPECT)
/** Линия смыкания: у середины — Y0 % высоты, к краям поднимается на RISE %. */
const Y0 = 54
const RISE = 14
/** Просвет между рядами, % высоты: рамки верхнего и нижнего зуба не касаются друг друга. */
const GAP = 3.6

/**
 * Подложка: мягкая розовая десна над корнями. До 2026-12-23 здесь были кости, носовая полость и пазухи «как на снимке» — рядом
 * с суммой это читалось как череп (владелец: «сзади скелет не страшно?»). План смотрит пациент: только зубы и десна.
 */
function GumLayer() {
  const occ = (x: number) => Y0 - RISE * ((x - 50) / (7.5 * STEP)) ** 2
  const xs = Array.from({ length: 51 }, (_, i) => i * 2)
  const line = (dy: number, list = xs) => list.map((x) => `${x} ${(occ(x) + dy).toFixed(2)}`).join(' L')
  const band = (from: number, to: number) => `M${line(from)} L${line(to, [...xs].reverse())} Z`
  const neck = 0.4 * TOOTH_H
  const root = 0.92 * TOOTH_H
  return (
    <svg className="pano-gum" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={band(-root, -neck)} />
      <path d={band(GAP + neck, GAP + root)} />
    </svg>
  )
}

export function PlanPanoChart({ dentition, teeth, planned, texts, work, stages }: {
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
  const rows = (['upper', 'lower'] as const).map((jaw) => ({
    jaw,
    numbers: (jaw === 'upper' ? UPPER_ROW : LOWER_ROW).map((n) => toothAt(n, dentition, charted)).filter((n): n is number => n != null),
  }))
  const jawName = (jaw: 'upper' | 'lower') => texts.jaws?.[jaw === 'upper' ? 0 : 1] ?? (jaw === 'upper' ? 'Верхняя челюсть' : 'Нижняя челюсть')

  return (
    <section className="plan-chart plan-pano" aria-label={texts.title}>
      <div className="pano-canvas" style={{ aspectRatio: `1 / ${ASPECT}` }}>
        <GumLayer />
        {rows.map(({ jaw, numbers }) => (
          <div key={jaw} className="pano-row" role="group" aria-label={jawName(jaw)} data-jaw={jaw}>
            {numbers.map((n, i) => {
              const t = byNumber.get(n)
              const inPlan = planned.has(n)
              const state = t?.state ?? 'HEALTHY'
              // Положение по дуге: t от −1 до 1 слева направо; линия смыкания — парабола
              const u = numbers.length > 1 ? (i - (numbers.length - 1) / 2) / ((numbers.length - 1) / 2) : 0
              const x = 50 + (i - (numbers.length - 1) / 2) * STEP
              const occlusal = Y0 - RISE * u * u
              // Наклон линии в точке: dy/dx в пикселях (высота рисунка = ASPECT ширины)
              const slope = (-2 * RISE * u * (2 / (numbers.length - 1 || 1)) * ASPECT) / STEP
              const angle = Math.atan(slope) * (180 / Math.PI)
              const label = [String(n), state !== 'HEALTHY' ? texts.state(state) : null, inPlan ? (texts.plannedLabel ?? texts.planned) : null, texts.extra?.(n) ?? null]
                .filter(Boolean).join(' · ')
              const stage = stages?.get(n)
              const style: CSSProperties = {
                left: `${x - WIDTH / 2}%`,
                top: `${jaw === 'upper' ? occlusal - TOOTH_H : occlusal + GAP}%`,
                width: `${WIDTH}%`,
                transformOrigin: jaw === 'upper' ? '50% 100%' : '50% 0%',
                transform: `rotate(${angle.toFixed(1)}deg)`,
                ['--a' as string]: `${angle.toFixed(1)}deg`,
              }
              return (
                <span key={n} className={`pano-tooth${inPlan ? ' planned' : ''}`} data-state={state} aria-label={label} style={style}>
                  <ToothGlyph number={n} state={t?.state ?? undefined} surfaces={t?.surfaces ?? undefined} endo={t?.endo} work={work?.get(n)} />
                  <b className="pano-num">{n}</b>
                  {stage != null && <em className="pano-stage" aria-hidden="true">{stage}</em>}
                </span>
              )
            })}
          </div>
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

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
 * плана — в рамке с номером этапа и «каким станет». Под зубами — мягкая «кость» челюсти. Рисунок зубов — тот же 3D-атлас,
 * что у рядов (ToothGlyph), только положение — по дуге. Только просмотр.
 */

/** Ширина зуба и шаг по дуге, % ширины рисунка: 16 зубов в ряд помещаются с запасом. */
const STEP = 5.15
const WIDTH = 4.8
/** Высота рисунка, % его ширины: два ряда зубов с линией смыкания и номерами. */
const ASPECT = 0.5
/** Зуб 40 × 72: высота в процентах высоты рисунка. */
const TOOTH_H = ((WIDTH * 72) / 40 / ASPECT)
/** Линия смыкания: у середины — Y0 % высоты, к краям поднимается на RISE %. */
const Y0 = 52
const RISE = 12

/** Подложка «как панорамный снимок»: кости челюстей голубым по тёмному — нижняя с ветвями вверх и каналом, верхняя с носовой полостью и пазухами. */
function GumLayer() {
  const occ = (x: number) => Y0 - RISE * ((x - 50) / (7.5 * STEP)) ** 2
  const xs = Array.from({ length: 41 }, (_, i) => 10 + i * 2)
  const line = (dy: number, list = xs) => list.map((x) => `${x.toFixed(1)} ${(occ(x) + dy).toFixed(2)}`).join(' L')
  const up = -0.42 * TOOTH_H
  const down = 0.8 + 0.42 * TOOTH_H
  const rev = [...xs].reverse()
  return (
    <svg className="pano-gum" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation=".45" /></filter>
        <filter id="grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".9 .5" numOctaves="3" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .9 -.35" />
        </filter>
        <linearGradient id="boneG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c7def0" stopOpacity=".7" /><stop offset="1" stopColor="#6d93b3" stopOpacity=".65" />
        </linearGradient>
        <linearGradient id="boneL" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#c7def0" stopOpacity=".7" /><stop offset="1" stopColor="#6d93b3" stopOpacity=".65" />
        </linearGradient>
      </defs>
      {/* верхняя челюсть: кость до линии десны, носовая полость и пазухи тёмными */}
      <path d={`M2 0 L${line(up)} L98 0 Z`} fill="url(#boneG)" className="pano-bone" filter="url(#soft)" />
      <path d="M47 4 C45 12 46 20 48.5 23 L51.5 23 C54 20 55 12 53 4 Z" className="pano-cavity" />
      <path d="M20 19 C24 14 31 14 35 18 C37 22 35 28 31 29 C25 30 20 27 20 19 Z" className="pano-cavity" />
      <path d="M80 19 C76 14 69 14 65 18 C63 22 65 28 69 29 C75 30 80 27 80 19 Z" className="pano-cavity" />
      {/* нижняя челюсть: тело, ветви вверх к суставам, канал */}
      <path d={`M3 6 C1 34 3 64 11 80 C22 95 38 99 50 99 C62 99 78 95 89 80 C97 64 99 34 97 6 L91 6 C90 26 92 44 94 52 L${line(down, rev)} L6 52 C8 44 10 26 9 6 Z`}
        fill="url(#boneL)" className="pano-bone" filter="url(#soft)" />
      {/* зерно снимка: мягкая трабекулярная текстура кости */}
      <rect x="0" y="0" width="100" height="100" filter="url(#grain)" className="pano-grain" />
      <path d="M8 42 C11 74 30 88 50 90 C70 88 89 74 92 42" className="pano-canal" />
      <path d={`M${line(up)}`} className="pano-gumline" />
      <path d={`M${line(down)}`} className="pano-gumline" />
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
                top: `${jaw === 'upper' ? occlusal - TOOTH_H : occlusal + 0.8}%`,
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

import { useMemo, type CSSProperties } from 'react'

import { toothAt, LOWER_ROW, UPPER_ROW, type Dentition } from '../../../src/medical/dentition'
import type { PlanFormulaTexts, PlanTooth } from '../../../src/medical/PlanFormula'
import { PlanWorkLegend } from '../../../src/medical/PlanWorkLegend'
import { ToothGlyph, ToothLegendItem } from '../../../src/medical/ToothGlyph'
import type { ToothWork } from '../../../src/medical/planKinds'
import { isMirrored, isUpperJaw, SPRITE_META, spriteScale, spriteShape } from './sprites-old'
import type { ToothState } from '../../../src/medical/toothStates'
import './old.css'

/**
 * Зубная формула плана «улыбкой» (владелец 2026-12-23: «зубы крупнее и ближе, как улыбка»): зубы стоят вплотную коронка к
 * коронке, как во рту, верхний ряд над нижним на одной дуге, края чуть приподняты. Ширина места — настоящая ширина коронки
 * рисунка (резец узкий, моляр широкий), поэтому пустот нет и зуб почти вдвое крупнее, чем при равном шаге. Состояние — на самом
 * зубе, зуб плана — на бирюзовой подложке и «каким станет». Рисунок зубов — тот же 3D-атлас, что у рядов (ToothGlyph).
 * Под корнями — мягкая десна: кости и пазухи «как на снимке» читались как череп. Только просмотр.
 */

/** Все размеры — в % ширины рисунка. Высота, поля по бокам, просвет между рядами, подъём краёв, середина дуги. */
const ASPECT = 0.56
const SIDE = 2.4
const GAP = 1.4
const RISE = 3.8
/** Наклон зубов по дуге — вполовину: корни крайних не уходят за рамку, зуб стоит ровно над зубом. */
const LEAN = 0.5
const MIDDLE = 30.6
/** Рисунок зуба — 40 × 72; от смыкания до номера, в тех же единицах. */
const [W, H, NUMBER_AT] = [40, 72, 77]
/** Просвет между соседними коронками, в единицах рисунка: зубы рядом, но не сливаются. */
const BETWEEN = 1

/**
 * Зуб над зубом: на рисунках атласа нижние резцы заметно уже верхних, и нижний ряд выходил короче («сверху как будто больше»,
 * владелец 2026-12-23). Верхние передние чуть меньше, нижние резцы крупнее — ширина рядов равна, 16 стоит точно над 46.
 */
const LOWER_INCISOR = 1.24
const UPPER_FRONT = 0.9
const fitOf = (n: number) => (isUpperJaw(n) ? (n % 10 <= 3 ? UPPER_FRONT : 1) : n % 10 <= 2 ? LOWER_INCISOR : 1)

type Spot = { n: number; upper: boolean; x: number; y: number; angle: number; cx: number; tip: number; half: number; w: number; mid: number }

/** Коронка зуба на рисунке: середина и край с учётом зеркала и масштаба (молочные мельче). */
function crown(n: number) {
  const m = SPRITE_META[spriteShape(n)]
  const scale = spriteScale(n)
  const fit = fitOf(n)
  return {
    w: W * fit, cx: fit * (W / 2 + (isMirrored(n) ? -1 : 1) * scale * (m.cx - W / 2)), tip: fit * (H / 2 + scale * (m.tip - H / 2)), half: m.hw * scale * fit,
    mid: fit * (H / 2 + scale * ((m.tip + m.neck) / 2 - H / 2)),
  }
}

const curve = (x: number) => MIDDLE - RISE * ((x - 50) / 50) ** 2

/** Места зубов: коронка к коронке, оба ряда в одном масштабе — по самому широкому. */
function smile(rows: { upper: boolean; numbers: number[] }[]): { unit: number; spots: Spot[] } {
  const crowns = (list: number[]) => list.reduce((sum, n) => sum + 2 * crown(n).half, 0)
  // Ряды одной ширины: чей чуть короче — у того просветы чуть больше (не хватает зубов — просвет обычный)
  const full = Math.max(1, ...rows.map((r) => crowns(r.numbers) + BETWEEN * (r.numbers.length - 1)))
  const unit = Math.min(0.3, (100 - 2 * SIDE) / full)
  return {
    unit,
    spots: rows.flatMap(({ upper, numbers }) => {
      const between = Math.min(2 * BETWEEN, (full - crowns(numbers)) / Math.max(1, numbers.length - 1))
      let left = 50 - ((crowns(numbers) + between * (numbers.length - 1)) * unit) / 2
      return numbers.map((n) => {
        const c = crown(n)
        const x = left + c.half * unit
        left += (2 * c.half + between) * unit
        return { n, upper, x, y: curve(x) + (upper ? 0 : GAP), angle: LEAN * Math.atan((-2 * RISE * (x - 50)) / 50 ** 2) * (180 / Math.PI), ...c }
      })
    }),
  }
}

/** Мягкая розовая десна за корнями — от шеек до верхушек. */
function GumLayer({ unit }: { unit: number }) {
  const xs = Array.from({ length: 51 }, (_, i) => i * 2)
  const line = (dy: number, list = xs) => list.map((x) => `${x} ${(curve(x) + dy).toFixed(2)}`).join(' L')
  const band = (from: number, to: number) => `M${line(from)} L${line(to, [...xs].reverse())} Z`
  return (
    <svg className="pano-gum" viewBox={`0 0 100 ${ASPECT * 100}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={band(-62 * unit, -26 * unit)} />
      <path d={band(GAP + 26 * unit, GAP + 62 * unit)} />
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
  const { unit, spots } = smile([UPPER_ROW, LOWER_ROW].map((row, i) => ({
    upper: i === 0, numbers: row.map((n) => toothAt(n, dentition, charted)).filter((n): n is number => n != null),
  })))
  const jawName = (jaw: 'upper' | 'lower') => texts.jaws?.[jaw === 'upper' ? 0 : 1] ?? (jaw === 'upper' ? 'Верхняя челюсть' : 'Нижняя челюсть')

  return (
    <section className="plan-chart plan-pano-old" aria-label={texts.title}>
      <div className="pano-canvas" style={{ aspectRatio: `1 / ${ASPECT}` }}>
        <GumLayer unit={unit} />
        {(['upper', 'lower'] as const).map((jaw) => (
          <div key={jaw} className="pano-row" role="group" aria-label={jawName(jaw)} data-jaw={jaw}>
            {spots.filter((p) => p.upper === (jaw === 'upper')).map(({ n, upper, x, y, angle, cx, tip, half, w, mid }) => {
              const t = byNumber.get(n)
              const h = (w * H) / W
              const inPlan = planned.has(n)
              const state = t?.state ?? 'HEALTHY'
              const label = [String(n), state !== 'HEALTHY' ? texts.state(state) : null, inPlan ? (texts.plannedLabel ?? texts.planned) : null, texts.extra?.(n) ?? null]
                .filter(Boolean).join(' · ')
              const stage = stages?.get(n)
              // Рисунок ставим кончиком коронки на дугу и поворачиваем вокруг середины коронки (иначе края рядов разъезжаются); номер — по той же оси, за корнем
              const tooth: CSSProperties = {
                left: `${x - cx * unit}%`, top: `${(y - tip * unit) / ASPECT}%`, width: `${w * unit}%`,
                transformOrigin: `${(cx / w) * 100}% ${(mid / h) * 100}%`, transform: `rotate(${angle.toFixed(1)}deg)`,
              }
              const out = (upper ? -1 : 1) * NUMBER_AT * unit
              const rad = (angle * Math.PI) / 180
              const number: CSSProperties = { left: `${x - Math.sin(rad) * out}%`, top: `${(y + Math.cos(rad) * out) / ASPECT}%` }
              const back: CSSProperties = {
                left: `${((cx - half) / w) * 100}%`, width: `${((2 * half) / w) * 100}%`,
                top: `${((upper ? tip - 70 : tip - 2) / h) * 100}%`, height: `${(72 / h) * 100}%`,
              }
              return (
                <span key={n} className={`pano-place${inPlan ? ' planned' : ''}`} data-state={state} aria-label={label}>
                  <span className="pano-tooth" style={tooth}>
                    {inPlan && <i className="pano-back" style={back} aria-hidden="true" />}
                    <ToothGlyph number={n} state={t?.state ?? undefined} surfaces={t?.surfaces ?? undefined} endo={t?.endo} work={work?.get(n)} />
                    {stage != null && <em className="pano-stage" data-jaw={jaw} aria-hidden="true">{stage}</em>}
                  </span>
                  <b className="pano-num" style={number}>{n}</b>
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

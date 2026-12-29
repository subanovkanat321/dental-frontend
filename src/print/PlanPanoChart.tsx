import { useMemo, type CSSProperties } from 'react'

import { toothAt, LOWER_ROW, UPPER_ROW, type Dentition } from '../medical/dentition'
import type { PlanFormulaTexts, PlanTooth } from '../medical/PlanFormula'
import { PlanWorkLegend } from '../medical/PlanWorkLegend'
import type { ToothWork } from '../medical/planKinds'
import { toothArt } from '../medical/toothSprites'
import type { ToothState } from '../medical/toothStates'
import { ToothGlyph } from '../medical/ToothGlyph'
import './planPanoChart.css'

/**
 * Зубная формула плана «улыбкой» (владелец 2026-12-23: «зубы крупнее и ближе, как улыбка»; 2026-12-27: «зубы красивые, но все
 * вместе не так смотрятся»): настоящие зубы в одном масштабе и одном свете (toothSprites.ts), коронка к коронке, верхний ряд над
 * нижним на одной дуге, без десны (образец владельца 2026-12-28: белые коронки, корни цвета слоновой кости). Состояние — на самом
 * зубе; зуб плана — «каким станет», с бирюзовым контуром. Костей и пазух нет: «как на снимке» читалось как череп.
 */

/** Все размеры — в % ширины рисунка. Поля по бокам и сверху, просвет между рядами, подъём краёв, выше чего рисунку не быть. */
const SIDE = 2.4
const TOP = 1.7
const GAP = 1.4
const RISE = 3.8
const TALLEST = 57
/** Наклон зубов по дуге — вполовину: корни крайних не уходят за рамку, зуб стоит ровно над зубом. */
const LEAN = 0.5
/** Рисунок зуба — 40 × 72. За верхушками корней — номер, дальше — номер этапа (расстояния в тех же единицах). */
const [W, H, TO_NUMBER, TO_STAGE] = [40, 72, 7, 9]

type Spot = {
  n: number; upper: boolean; x: number; y: number; angle: number
  /** Коронка: полуширина, высота; длина зуба от смыкания до верхушки корня */
  half: number; high: number; long: number
  /** Где на рисунке край коронки и её середина */
  tip: number; mid: number
}

function measure(n: number) {
  const { neck, tip, hw, scale, canals } = toothArt(n)
  const at = (y: number) => H / 2 + scale * (y - H / 2)
  const apex = canals.flat().reduce((far, [, y]) => (Math.abs(y - tip) > Math.abs(far - tip) ? y : far), neck)
  return { half: hw * scale, high: Math.abs(tip - neck) * scale, long: Math.abs(apex - tip) * scale, tip: at(tip), mid: at((tip + neck) / 2) }
}

/** Дуга смыкания: на сколько край ряда выше его середины. */
const lift = (x: number) => RISE * ((x - 50) / 50) ** 2

/** Места зубов: коронка к коронке, оба ряда в одном масштабе — по самому широкому (молочных меньше — они крупнее). */
function smile(rows: { upper: boolean; numbers: number[] }[], staged: boolean): { unit: number; long: number; height: number; spots: Spot[] } {
  const wide = (list: number[]) => list.reduce((sum, n) => sum + 2 * measure(n).half, 0)
  const full = Math.max(1, ...rows.map((r) => wide(r.numbers)))
  const long = Math.max(1, ...rows.flatMap((r) => r.numbers.map((n) => measure(n).long)))
  const out = long + TO_NUMBER + (staged ? TO_STAGE : 2.5)
  const unit = Math.min((100 - 2 * SIDE) / full, (TALLEST - GAP - RISE - 2 * TOP) / 2 / out)
  const middle = TOP + RISE + out * unit
  return {
    unit, long, height: middle + GAP + out * unit + TOP,
    spots: rows.flatMap(({ upper, numbers }) => {
      const between = Math.min(1, (full - wide(numbers)) / Math.max(1, numbers.length - 1))
      let left = 50 - ((wide(numbers) + between * (numbers.length - 1)) * unit) / 2
      return numbers.map((n) => {
        const m = measure(n)
        const x = left + m.half * unit
        left += (2 * m.half + between) * unit
        return { n, upper, x, y: middle - lift(x) + (upper ? 0 : GAP), angle: LEAN * Math.atan((-2 * RISE * (x - 50)) / 50 ** 2) * (180 / Math.PI), ...m }
      })
    }),
  }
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
  const { unit, long, height, spots } = smile([UPPER_ROW, LOWER_ROW].map((row, i) => ({
    upper: i === 0, numbers: row.map((n) => toothAt(n, dentition, charted)).filter((n): n is number => n != null),
  })), !!stages?.size)
  // Номера — одного размера, чтобы помещались и у самых узких зубов
  const font = Math.min(2.3, ...spots.map((p) => 1.3 * p.half * unit))
  const jawName = (jaw: 'upper' | 'lower') => texts.jaws?.[jaw === 'upper' ? 0 : 1] ?? (jaw === 'upper' ? 'Верхняя челюсть' : 'Нижняя челюсть')

  return (
    <section className="plan-chart plan-pano" aria-label={texts.title}>
      <div className="pano-canvas" style={{ aspectRatio: `100 / ${height.toFixed(2)}`, '--pano-num': `${font.toFixed(2)}cqw` } as CSSProperties}>
        {(['upper', 'lower'] as const).map((jaw) => (
          <div key={jaw} className="pano-row" role="group" aria-label={jawName(jaw)} data-jaw={jaw}>
            {spots.filter((p) => p.upper === (jaw === 'upper')).map(({ n, upper, x, y, angle, tip, mid }) => {
              const t = byNumber.get(n)
              const inPlan = planned.has(n)
              const state = t?.state ?? 'HEALTHY'
              const label = [String(n), state !== 'HEALTHY' ? texts.state(state) : null, inPlan ? (texts.plannedLabel ?? texts.planned) : null, texts.extra?.(n) ?? null]
                .filter(Boolean).join(' · ')
              const stage = stages?.get(n)
              // Рисунок ставим кончиком коронки на дугу и поворачиваем вокруг середины коронки (иначе края рядов разъезжаются); номер — по той же оси, за корнем
              const tooth: CSSProperties = {
                left: `${x - (W / 2) * unit}%`, top: `${((y - tip * unit) / height) * 100}%`, width: `${W * unit}%`,
                transformOrigin: `50% ${(mid / H) * 100}%`, transform: `rotate(${angle.toFixed(1)}deg)`,
              }
              const rad = (angle * Math.PI) / 180
              const beyond = (away: number): CSSProperties => {
                const out = (upper ? -1 : 1) * away * unit
                return { left: `${x - Math.sin(rad) * out}%`, top: `${((y + Math.cos(rad) * out) / height) * 100}%` }
              }
              return (
                <span key={n} className={`pano-place${inPlan ? ' planned' : ''}`} data-state={state} aria-label={label}>
                  <span className="pano-tooth" style={tooth}>
                    <ToothGlyph number={n} state={t?.state ?? undefined} surfaces={t?.surfaces ?? undefined} endo={t?.endo} work={work?.get(n)} planned={inPlan} />
                  </span>
                  <b className="pano-num" style={beyond(long + TO_NUMBER)}>{n}</b>
                  {stage != null && <em className="pano-stage" style={beyond(long + TO_NUMBER + TO_STAGE)} aria-hidden="true">{stage}</em>}
                </span>
              )
            })}
          </div>
        ))}
      </div>
      <p className="plan-chart-legend">
        {used.length > 0 && !!work?.size && <span className="plan-work-title">Сейчас:</span>}
        {used.map((s) => <span key={s} className="tooth-legend-item"><ToothGlyph number={36} state={s} crop className="mini" />{texts.state(s)}</span>)}
        {planned.size > 0 && !work && <span className="plan-chart-key"><span className="plan-chart-box" aria-hidden="true" /> {texts.planned}</span>}
      </p>
      {work && (
        <PlanWorkLegend work={work} texts={texts.work} title={used.length ? 'По плану:' : undefined}>
          {!!stages?.size && <span className="plan-chart-key"><em className="pano-stage key" aria-hidden="true">1</em> номер этапа</span>}
        </PlanWorkLegend>
      )}
    </section>
  )
}

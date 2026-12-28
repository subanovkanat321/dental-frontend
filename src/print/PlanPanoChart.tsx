import { useId, useMemo, type CSSProperties } from 'react'

import { toothAt, LOWER_ROW, UPPER_ROW, type Dentition } from '../medical/dentition'
import type { PlanFormulaTexts, PlanTooth } from '../medical/PlanFormula'
import { PlanWorkLegend } from '../medical/PlanWorkLegend'
import type { ToothWork } from '../medical/planKinds'
import { rowArt } from '../medical/toothRow'
import type { ToothState } from '../medical/toothStates'
import { SheetTooth } from './PlanRowTooth'
import './planPanoChart.css'

/**
 * Зубная формула плана «улыбкой» (владелец 2026-12-23: «зубы крупнее и ближе, как улыбка»; 2026-12-27: «зубы красивые, но все
 * вместе не так смотрятся»): настоящие зубы в одном масштабе и одном свете (toothRow.ts), коронка к коронке, верхний ряд над
 * нижним на одной дуге. Десна обнимает шейки и заходит сосочками между зубами, корни видны сквозь неё. Состояние — на самом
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
/** Радиус дуги смыкания: десна гаснет к верхушкам корней ровно вдоль неё. */
const RADIUS = (50 ** 2 + RISE ** 2) / (2 * RISE)

type Spot = {
  n: number; upper: boolean; gone: boolean; x: number; y: number; angle: number
  /** Коронка: полуширина, высота; длина зуба от смыкания до верхушки корня */
  half: number; high: number; long: number
  /** Где на рисунке край коронки и её середина */
  tip: number; mid: number
}

function measure(n: number) {
  const { neck, tip, hw, scale, canals } = rowArt(n)
  const at = (y: number) => H / 2 + scale * (y - H / 2)
  const apex = canals.flat().reduce((far, [, y]) => (Math.abs(y - tip) > Math.abs(far - tip) ? y : far), neck)
  return { half: hw * scale, high: Math.abs(tip - neck) * scale, long: Math.abs(apex - tip) * scale, tip: at(tip), mid: at((tip + neck) / 2) }
}

/** Дуга смыкания: на сколько край ряда выше его середины. */
const lift = (x: number) => RISE * ((x - 50) / 50) ** 2

/** Места зубов: коронка к коронке, оба ряда в одном масштабе — по самому широкому (молочных меньше — они крупнее). */
function smile(rows: { upper: boolean; numbers: number[] }[], staged: boolean, gone: (n: number) => boolean): { unit: number; long: number; middle: number; height: number; spots: Spot[] } {
  const wide = (list: number[]) => list.reduce((sum, n) => sum + 2 * measure(n).half, 0)
  const full = Math.max(1, ...rows.map((r) => wide(r.numbers)))
  const long = Math.max(1, ...rows.flatMap((r) => r.numbers.map((n) => measure(n).long)))
  const out = long + TO_NUMBER + (staged ? TO_STAGE : 2.5)
  const unit = Math.min((100 - 2 * SIDE) / full, (TALLEST - GAP - RISE - 2 * TOP) / 2 / out)
  const middle = TOP + RISE + out * unit
  return {
    unit, long, middle, height: middle + GAP + out * unit + TOP,
    spots: rows.flatMap(({ upper, numbers }) => {
      const between = Math.min(1, (full - wide(numbers)) / Math.max(1, numbers.length - 1))
      let left = 50 - ((wide(numbers) + between * (numbers.length - 1)) * unit) / 2
      return numbers.map((n) => {
        const m = measure(n)
        const x = left + m.half * unit
        left += (2 * m.half + between) * unit
        return { n, upper, gone: gone(n), x, y: middle - lift(x) + (upper ? 0 : GAP), angle: LEAN * Math.atan((-2 * RISE * (x - 50)) / 50 ** 2) * (180 / Math.PI), ...m }
      })
    }),
  }
}

/**
 * Десна одной челюсти: край — по шейкам, между зубами — сосочки, на месте удалённого — ровный гребень; к верхушкам корней
 * розовый гаснет (градиент по окружности дуги, без размытия — на печати чисто).
 */
function Gum({ spots, unit, long, middle, upper, id }: { spots: readonly Spot[]; unit: number; long: number; middle: number; upper: boolean; id: string }) {
  if (!spots.length) return null
  const base = upper ? 0 : GAP
  const at = (x: number, away: number) => `${x.toFixed(2)} ${(middle - lift(x) + base + (upper ? -away : away) * unit).toFixed(2)}`
  // Сосочек: между зубами — до середины коронки, у пустого места — ниже
  const peak = (a: Spot, b: Spot) => (a.gone && b.gone ? 1.02 : a.gone || b.gone ? 0.86 : 0.6) * Math.min(a.high, b.high)
  const first = spots[0]!, last = spots[spots.length - 1]!
  // За крайними зубами десна продолжается и сходит на нет; у молочного прикуса места по бокам больше — мягче
  const beyond = Math.min(26, 12 + Math.max(0, first.x / unit - first.half - SIDE / unit))
  const [from, to] = [first.x - (first.half + beyond) * unit, last.x + (last.half + beyond) * unit]
  let edge = `M${at(from, first.high)}L${at(first.x - (first.half + 1.5) * unit, first.high)}`
  spots.forEach((s, i) => {
    const next = spots[i + 1]
    const x = next ? (s.x + s.half * unit + next.x - next.half * unit) / 2 : s.x + (s.half + 1.5) * unit
    edge += `Q${at(s.x, s.high * (s.gone ? 1.08 : 1.25))} ${at(x, next ? peak(s, next) : last.high)}`
  })
  edge += `L${at(to, last.high)}`
  const far = long
  const back = Array.from({ length: 27 }, (_, i) => at(to - ((to - from) * i) / 26, far + 4)).join('L')
  const fade = (beyond * unit) / (to - from)
  const ring = (away: number) => RADIUS + base + (upper ? -away : away) * unit
  const outer = upper ? ring(0) : ring(far)
  const stops: [number, string, number][] = [[0.12, '#f9cac3', 1], [0.36, '#f4b5ae', 1], [0.6, '#efa8a2', 0.92], [0.82, '#efa9a3', 0.5], [1, '#f2b3ad', 0]]
  return (
    <g mask={`url(#e${id})`}>
      <linearGradient id={`s${id}`} gradientUnits="userSpaceOnUse" x1={from} x2={to}>
        {[0, fade, 1 - fade, 1].map((offset, i) => <stop key={i} offset={offset} stopColor="#fff" stopOpacity={i % 3 ? 1 : 0} />)}
      </linearGradient>
      <mask id={`e${id}`} maskUnits="userSpaceOnUse" x="-20" y="0" width="140" height="100"><rect x="-20" width="140" height="100" fill={`url(#s${id})`} /></mask>
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="50" cy={middle - RADIUS} r={outer}>
        {(upper ? [...stops].reverse() : stops).map(([part, color, opacity]) => <stop key={part} offset={ring(part * far) / outer} stopColor={color} stopOpacity={opacity} />)}
      </radialGradient>
      <path d={`${edge}L${back}Z`} fill={`url(#${id})`} />
      <path className="pano-gum-edge" d={edge} />
    </g>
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
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const byNumber = useMemo(() => new Map(teeth.map((t) => [t.number, t])), [teeth])
  const charted = useMemo(() => teeth.map((t) => ({ number: t.number, state: t.state ?? undefined })), [teeth])
  const used = [...new Set(teeth.filter((t) => !work?.has(t.number)).map((t) => t.state).filter((s): s is ToothState => !!s && s !== 'HEALTHY'))]
  // Пустое место: удалён и планом не занят (мост и имплант его закрывают) или удаление по плану уже сделано
  const gone = (n: number) => {
    const w = work?.get(n)
    return w?.done.includes('EXTRACTION') || (byNumber.get(n)?.state === 'MISSING' && ![...(w?.plan ?? []), ...(w?.done ?? [])].some((k) => k === 'IMPLANT' || k === 'BRIDGE' || k === 'CROWN'))
  }
  const { unit, long, middle, height, spots } = smile([UPPER_ROW, LOWER_ROW].map((row, i) => ({
    upper: i === 0, numbers: row.map((n) => toothAt(n, dentition, charted)).filter((n): n is number => n != null),
  })), !!stages?.size, (n) => !!gone(n))
  // Номера — одного размера, чтобы помещались и у самых узких зубов
  const font = Math.min(2.3, ...spots.map((p) => 1.3 * p.half * unit))
  const jawName = (jaw: 'upper' | 'lower') => texts.jaws?.[jaw === 'upper' ? 0 : 1] ?? (jaw === 'upper' ? 'Верхняя челюсть' : 'Нижняя челюсть')

  return (
    <section className="plan-chart plan-pano" aria-label={texts.title}>
      <div className="pano-canvas" style={{ aspectRatio: `100 / ${height.toFixed(2)}`, '--pano-num': `${font.toFixed(2)}cqw` } as CSSProperties}>
        <svg className="pano-gum" viewBox={`0 0 100 ${height.toFixed(2)}`} preserveAspectRatio="none" aria-hidden="true">
          <Gum id={`u${uid}`} upper unit={unit} long={long} middle={middle} spots={spots.filter((p) => p.upper)} />
          <Gum id={`l${uid}`} upper={false} unit={unit} long={long} middle={middle} spots={spots.filter((p) => !p.upper)} />
        </svg>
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
                    <SheetTooth number={n} state={t?.state ?? undefined} surfaces={t?.surfaces ?? undefined} endo={t?.endo} work={work?.get(n)} planned={inPlan} />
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
        {used.map((s) => <span key={s} className="tooth-legend-item"><SheetTooth number={36} state={s} crop className="mini" />{texts.state(s)}</span>)}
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

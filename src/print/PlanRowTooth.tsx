import { memo, useId } from 'react'

import { canalPath } from '../medical/canals'
import { afterPlan, type ToothWork } from '../medical/planKinds'
import { SurfaceMarks } from '../medical/ToothGlyph'
import { rowArt, type RowArt } from '../medical/toothRow'
import { isMirrored, isUpperJaw } from '../medical/toothSprites'
import { hasCanals, hasSurfaces, type Surface, type ToothEndo, type ToothState } from '../medical/toothStates'
import './planRowTooth.css'

/** Рисунок зуба — 40 × 72, коронка верхнего — вниз; середина коронки — ровно посередине рисунка. */
const [W, H, CX] = [40, 72, 20]

type Side = { art: RowArt; /** Куда смотрит коронка: 1 — вниз (верхний зуб), −1 — вверх */ dir: 1 | -1 }

/** Уровень по оси зуба: 0 — шейка, плюс — к краю коронки, минус — к верхушке корня. */
const level = ({ art, dir }: Side, k: number) => art.neck + dir * k

/** Видимая часть коронки — над десной: край десны дугой (посередине зуба ниже, к соседям выше), как на картинке. */
function crownPath(s: Side): string {
  const { hw, tip, gum: [mid, arc] } = s.art
  const side = level(s, mid + arc), end = tip + s.dir * 6
  return `M${CX - hw - 8} ${side}H${CX - hw}Q${CX} ${level(s, mid - arc)} ${CX + hw} ${side}H${CX + hw + 8}V${end}H${CX - hw - 8}Z`
}

/** Имплант: винт сужается к верхушке, по бокам — резьба. Радиус — по ширине зуба. */
function fixture(s: Side): { body: string; threads: string } {
  const top = Math.min(5, Math.max(3.5, s.art.hw * 0.44)), turns = 9, pitch = 2.45
  const r = (k: number) => top * (1 - 0.34 * (k / (turns * pitch)) ** 1.6)
  const at = (x: number, k: number) => `${(CX + x).toFixed(1)} ${level(s, -k).toFixed(1)}`
  const start = 1.6, end = start + turns * pitch
  const steps = Array.from({ length: turns }, (_, i) => start + i * pitch)
  const right = steps.map((k) => `L${at(r(k), k)}L${at(r(k) + 0.95, k + pitch * 0.45)}L${at(r(k), k + pitch * 0.8)}`).join('')
  const left = [...steps].reverse().map((k) => `L${at(-r(k), k + pitch * 0.8)}L${at(-r(k) - 0.95, k + pitch * 0.45)}L${at(-r(k), k)}`).join('')
  const tipR = r(turns * pitch)
  return {
    body: `M${at(-top * 0.8, -1.4)}L${at(top * 0.8, -1.4)}L${at(top, 0.6)}${right}L${at(tipR, end)}Q${at(tipR * 0.7, end + 2)} ${at(0, end + 2)}Q${at(-tipR * 0.7, end + 2)} ${at(-tipR, end)}${left}L${at(-top, 0.6)}Z`,
    threads: steps.map((k) => `M${at(-r(k) - 0.95, k + pitch * 0.45)}Q${at(0, k + pitch * 1.05)} ${at(r(k) + 0.95, k + pitch * 0.45)}`).join(''),
  }
}

/**
 * Один зуб ряда на листе плана ({@link PlanPanoChart}): настоящий зуб с полупрозрачным корнем (десна под ним — от ряда) и
 * пометки поверх — кариес, пломба, коронка, каналы, имплант. С планом зуб рисуем «каким станет» (planKinds.afterPlan):
 * несделанное — красным, как в бумажной формуле, сделанное — обычным цветом и ✓. Пометки не закрывают зуб краской, а
 * окрашивают его: свет и тени эмали остаются видны.
 */
export const PlanRowTooth = memo(function PlanRowTooth({ number, state: base = 'HEALTHY', surfaces, endo: baseEndo, work, planned = false }: {
  number: number
  state?: ToothState
  surfaces?: readonly Surface[]
  endo?: ToothEndo | null
  work?: ToothWork | null
  /** Зуб в плане — светящийся контур */
  planned?: boolean
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const art = rowArt(number)
  const s: Side = { art, dir: isUpperJaw(number) ? 1 : -1 }
  const { hw, tip, neck, scale, outline } = art
  const drawn = work ? afterPlan(base, baseEndo, work) : null
  const state = drawn?.state ?? base
  const endo = drawn ? drawn.endo : baseEndo
  const canals = endo && endo !== 'NONE' && hasCanals(state) ? endo : null
  const parts = hasSurfaces(state) && surfaces?.length ? surfaces : null
  const implant = state === 'IMPLANT' ? fixture(s) : null
  // Корня нет: имплант или зуб моста на месте удалённого
  const rootless = implant != null || (base === 'MISSING' && state === 'CROWN')
  const high = Math.abs(tip - neck)
  const on = (f: number) => level(s, high * f)
  const flip = (isMirrored(number) ? -1 : 1) * scale
  const url = (id: string) => `url(#${id}${uid})`
  const crown = crownPath(s)
  const cross = Math.min(hw, 11)

  return (
    <svg className="tooth-glyph row-tooth" viewBox={`0 0 ${W} ${H}`} data-state={state} data-endo={canals ?? undefined} data-shape={art.shape}
      data-plan={drawn?.parts.length ? drawn.parts.join(' ') : undefined} data-done={drawn?.done || undefined} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`t${uid}`}><path d={outline} /></clipPath>
        <clipPath id={`k${uid}`}><path d={crown} /></clipPath>
        {/* Свечение — только снаружи зуба: сквозь полупрозрачный корень его не видно */}
        {planned && <clipPath id={`o${uid}`}><path clipRule="evenodd" d={`M-20 -20H60V92H-20Z${outline}`} /></clipPath>}
        {state === 'CARIES' && (
          <radialGradient id={`c${uid}`}>
            <stop offset="0" stopColor="#3d2210" /><stop offset=".55" stopColor="#5e3714" stopOpacity=".92" /><stop offset="1" stopColor="#8a5a2a" stopOpacity="0" />
          </radialGradient>
        )}
        {implant && (
          <linearGradient id={`m${uid}`} className="row-metal">
            <stop offset="0" /><stop offset=".3" /><stop offset=".58" /><stop offset="1" />
          </linearGradient>
        )}
      </defs>
      <g transform={`translate(${W / 2} ${H / 2}) scale(${flip} ${scale}) translate(${-W / 2} ${-H / 2})`}>
        {planned && (
          <g className="row-glow" data-part="glow">
            <g clipPath={rootless ? url('k') : undefined}><g clipPath={url('o')}>{[9, 6, 3].map((w) => <path key={w} d={outline} strokeWidth={w} />)}</g></g>
            {implant && [6, 3].map((w) => <path key={w} d={implant.body} strokeWidth={w} />)}
          </g>
        )}
        {implant && (
          <g data-part="implant">
            <path className="row-screw" d={implant.body} fill={url('m')} />
            <path className="row-thread" d={implant.threads} />
          </g>
        )}
        <g className="row-body" data-part="tooth" clipPath={rootless ? url('k') : undefined}>
          <image href={art.url} width={W} height={H} preserveAspectRatio="none" />
        </g>
        <g className="row-marks" clipPath={url('t')}>
          <g clipPath={url('k')}>
            {parts && <SurfaceMarks m={{ neck, tip, cx: CX, hw }} upper={s.dir > 0} surfaces={parts} />}
            {state === 'CARIES' && !parts && (
              <g data-part="caries" fill={url('c')}>
                <ellipse cx={CX + hw * 0.2} cy={on(0.66)} rx={hw * 0.5} ry={high * 0.2} />
                <circle cx={CX - hw * 0.45} cy={on(0.82)} r={2.3} />
              </g>
            )}
            {state === 'FILLING' && !parts && <ellipse className="row-filling" data-part="filling" cx={CX} cy={on(0.98)} rx={hw * 0.72} ry={high * 0.3} />}
            {state === 'CROWN' && <path className="row-crown" data-part="crown-cap" d={crown} />}
          </g>
          {/* Каналы — поверх пломбы и коронки: под ними они и есть */}
          {canals && (
            <g className="row-canals" data-part={canals === 'CANALS_FILLED' ? 'canals-filled' : 'pulp-removed'} data-endo={canals}>
              {[0, 1].map((k) => art.canals.map((c, i) => <path key={`${k}${i}`} className={k ? undefined : 'halo'} d={canalPath(c)} />))}
            </g>
          )}
        </g>
        {state === 'TREATING' && !parts && <circle className="row-dot" data-part="treating" cx={CX} cy={on(0.55)} r="3" />}
        {drawn?.parts.includes('other') && <circle className="row-other" data-part="plan-other" cx={CX} cy={on(0.55)} r="3.8" />}
        {drawn?.parts.includes('extract') && [0, 1].map((k) => (
          <path key={k} className={`row-cross${k ? '' : ' halo'}`} data-part={k ? 'plan-extract' : undefined}
            d={`M${CX - cross} ${on(0.02)}L${CX + cross} ${on(1.06)}M${CX + cross} ${on(0.02)}L${CX - cross} ${on(1.06)}`} />
        ))}
        {drawn?.done && (
          <g className="row-done" data-part="done" transform={`translate(${CX} ${on(0.56)}) scale(${(flip < 0 ? -1 : 1) * Math.min(1, hw / 8)} ${Math.min(1, hw / 8)})`}>
            <circle r="4.6" /><path d="M-2.2 .1l1.6 1.7 2.9-3.4" />
          </g>
        )}
      </g>
    </svg>
  )
})

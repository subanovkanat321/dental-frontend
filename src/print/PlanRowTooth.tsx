import { memo, useId } from 'react'

import { canalPath } from '../medical/canals'
import { afterPlan, type ToothWork } from '../medical/planKinds'
import { SurfaceMarks, ToothGlyph } from '../medical/ToothGlyph'
import { rowArt, useRowOk, type RowArt } from '../medical/toothRow'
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

/** Край десны вокруг одного зуба (карточка «сейчас → после»): по шейке, с сосочками по бокам; зуба нет — ровный гребень. */
function gumEdge(s: Side, gone: boolean): string {
  const { hw, gum: [mid, arc] } = s.art
  const at = (x: number, k: number) => `${CX + x} ${level(s, k)}`
  if (gone) return `M${at(-CX - 1, 2)}Q${at(0, -3)} ${at(CX + 1, 2)}`
  const [side, top] = [hw + 2.4, mid + arc + 2.6]
  return `M${at(-CX - 1, mid)}Q${at(-side - 3, mid + 1)} ${at(-side, top)}Q${at(0, mid - arc * 1.9)} ${at(side, top)}Q${at(side + 3, mid + 1)} ${at(CX + 1, mid)}`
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

/** Точки далеко за рисунком: без них у окрашенной пломбы и коронки видна тонкая линия — по границе вырезанной области. */
const FAR = 'M-40 -40h.01v.01zM80 112h.01v.01z'

/** Металл винта с бликом; по плану — тем же красным, что вся несделанная работа. */
const METAL = { real: ['#74868c', '#f6f9fa', '#bccace', '#74868c'], plan: ['#c0402f', '#ffeae6', '#f0a396', '#c0402f'] }

type Look = {
  number: number
  state?: ToothState
  surfaces?: readonly Surface[]
  endo?: ToothEndo | null
  work?: ToothWork | null
}

/**
 * Один зуб листа плана: в ряду ({@link PlanPanoChart}) и в карточке «сейчас → после». Настоящий зуб с полупрозрачным корнем и
 * пометки поверх — кариес, пломба, коронка, каналы, имплант. С планом зуб рисуем «каким станет» (planKinds.afterPlan):
 * несделанное — красным, как в бумажной формуле, сделанное — обычным цветом и ✓. Пломба и коронка окрашивают эмаль, а не
 * закрывают её: блики и тени зуба остаются видны.
 */
export const PlanRowTooth = memo(function PlanRowTooth({ number, state: base = 'HEALTHY', surfaces, endo: baseEndo, work, planned = false, bed = false, crop = false, className }: Look & {
  /** Зуб в плане — светящийся контур */
  planned?: boolean
  /** Своя десна — когда зуб нарисован один, не в ряду */
  bed?: boolean
  /** Только коронка — значок в подписях под рисунком */
  crop?: boolean
  className?: string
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
  const gone = state === 'MISSING'
  // Корня нет: имплант, зуб моста на месте удалённого, пустое место
  const crownOnly = implant != null || gone || (base === 'MISSING' && state === 'CROWN')
  const high = Math.abs(tip - neck)
  const on = (f: number) => level(s, high * f)
  const flip = (isMirrored(number) ? -1 : 1) * scale
  const url = (id: string) => `url(#${id}${uid})`
  const crown = crownPath(s)
  const cross = Math.min(hw, 11)

  return (
    <svg className={`tooth-glyph row-tooth${crop ? ' crop' : ''}${className ? ` ${className}` : ''}`} viewBox={crop ? `3 ${s.dir > 0 ? H - 40 : 6} 34 34` : `0 0 ${W} ${H}`} data-state={state} data-endo={canals ?? undefined}
      data-shape={art.shape} data-plan={drawn?.parts.length ? drawn.parts.join(' ') : undefined} data-done={drawn?.done || undefined} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`t${uid}`}><path d={outline + FAR} /></clipPath>
        <clipPath id={`k${uid}`}><path d={crown} /></clipPath>
        {/* Свечение — только снаружи зуба: сквозь полупрозрачный корень его не видно */}
        {planned && <clipPath id={`o${uid}`}><path clipRule="evenodd" d={`M-20 -20H60V92H-20Z${outline}`} /></clipPath>}
        {state === 'CARIES' && (
          <radialGradient id={`c${uid}`}>
            <stop offset="0" stopColor="#4a2a12" /><stop offset=".5" stopColor="#6f4319" stopOpacity=".95" /><stop offset="1" stopColor="#a3713c" stopOpacity="0" />
          </radialGradient>
        )}
        {implant && (
          <linearGradient id={`m${uid}`}>
            {METAL[drawn?.parts.includes('implant') ? 'plan' : 'real'].map((color, i) => <stop key={i} offset={[0, 0.3, 0.58, 1][i]} stopColor={color} />)}
          </linearGradient>
        )}
        {bed && (
          <>
            <linearGradient id={`g${uid}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={on(0.6)} y2={level(s, -44)}>
              <stop offset="0" stopColor="#f9cac3" /><stop offset=".3" stopColor="#f4b5ae" /><stop offset=".66" stopColor="#f0aaa4" stopOpacity=".7" /><stop offset="1" stopColor="#f2b3ad" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`f${uid}`} gradientUnits="userSpaceOnUse" x1="0" x2={W}>
              <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".2" stopColor="#fff" /><stop offset=".8" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`e${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}><rect width={W} height={H} fill={url('f')} /></mask>
          </>
        )}
      </defs>
      <g transform={`translate(${W / 2} ${H / 2}) scale(${flip} ${scale}) translate(${-W / 2} ${-H / 2})`}>
        {bed && (
          <g data-part="gum" mask={url('e')}>
            <path d={`${gumEdge(s, gone)}V${level(s, -46)}H-1Z`} fill={url('g')} /><path className="row-gum" d={gumEdge(s, gone)} />
          </g>
        )}
        {planned && (
          <g className="row-glow" data-part="glow">
            <g clipPath={crownOnly ? url('k') : undefined}><g clipPath={url('o')}>{[9, 6, 2.6].map((w) => <path key={w} d={outline} strokeWidth={w} />)}</g></g>
            {implant && [6, 2.6].map((w) => <path key={w} d={implant.body} strokeWidth={w} />)}
          </g>
        )}
        {implant && (
          <g data-part="implant">
            <path className="row-screw" d={implant.body} fill={url('m')} />
            <path className="row-thread" d={implant.threads} />
          </g>
        )}
        <g className="row-body" data-part={gone ? 'missing' : 'tooth'} clipPath={crownOnly ? url('k') : undefined}>
          <image href={art.url} width={W} height={H} preserveAspectRatio="none" />
          {gone && <path className="row-ghost" d={outline} />}
        </g>
        <g className="row-tint" clipPath={url('t')}>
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
        </g>
        {/* Каналы — поверх пломбы и коронки: под ними они и есть */}
        {canals && (
          <g className="row-canals" data-part={canals === 'CANALS_FILLED' ? 'canals-filled' : 'pulp-removed'} data-endo={canals} clipPath={url('t')}>
            {[0, 1].map((k) => art.canals.map((c, i) => <path key={`${k}${i}`} className={k ? undefined : 'halo'} d={canalPath(c)} />))}
          </g>
        )}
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

/** Зуб листа плана; картинки ряда не загрузились — рисунок карты зубов. */
export function SheetTooth({ planned, bed, crop, className, ...look }: Look & { planned?: boolean; bed?: boolean; crop?: boolean; className?: string }) {
  return useRowOk() ? <PlanRowTooth {...look} planned={planned} bed={bed} crop={crop} className={className} /> : <ToothGlyph {...look} className={className} />
}

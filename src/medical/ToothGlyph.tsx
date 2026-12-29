import { memo, useId } from 'react'

import { canalDepth, canalPath, formatMm, layoutCanals, type Canal } from './canals'
import { isPrimaryTooth } from './dentition'
import { afterPlan, type ToothWork } from './planKinds'
import { SurfaceDiagram } from './SurfaceDiagram'
import { ToothSchematic } from './ToothSchematic'
import { hasCanals, hasSurfaces, type Surface, type ToothEndo, type ToothState } from './toothStates'
import { isMirrored, isUpperJaw as isUpperTooth, toothArt, useTeethOk, type ToothArt } from './toothSprites'
import './toothGlyph.css'

/**
 * Зуб «как настоящий» (2026-12-29, образец владельца): белая коронка и корни цвета слоновой кости — картинка из 3D-модели, у
 * каждого места в челюсти своя (toothSprites.ts), один рисунок на карте, в приёме, в плане, на печати и у пациента. Состояние —
 * пометками поверх (SVG): кариес, пломба и коронка окрашивают эмаль, а не закрывают её — блики и тени остаются видны; имплант —
 * винт вместо корня. Пометки обрезаны по контуру зуба и по коронке.
 *
 * Рисунок 40 × 72: верхний зуб — коронкой вниз (корни вверх), нижний — коронкой вверх, как в бумажной формуле.
 * Зубы чётных четвертей — зеркало картинки. Не загрузились картинки — схематичный зуб (ToothSchematic).
 */

const W = 40
const H = 72
/** Середина коронки — ровно посередине рисунка. */
const CX = 20

type Crown = { neck: number; tip: number; cx: number; hw: number }

/** Точка на оси коронки: f = 0 — шейка, 1 — режущий край или бугры. */
const along = (m: Crown, f: number) => m.neck + (m.tip - m.neck) * f

/**
 * Поверхности (V161) на виде сбоку: окклюзионная (режущий край) — полоса у края коронки, мезиальная и дистальная —
 * края коронки, вестибулярная — пятно посередине (эту сторону и видно), оральная — кольцо вокруг него.
 * Картинка верхнего зуба — 1-я четверть (мезиальная справа), нижнего — 3-я (мезиальная слева); зеркало — у группы.
 */
export function SurfaceMarks({ m, upper, surfaces }: { m: Crown; upper: boolean; surfaces: readonly Surface[] }) {
  const top = Math.min(m.neck, m.tip) - 2, len = Math.abs(m.tip - m.neck) + 4
  const sideW = m.hw * 0.7
  const side = (right: boolean) => <rect x={right ? m.cx + m.hw - sideW : m.cx - m.hw - 2} y={top} width={sideW + 2} height={len} />
  const o0 = along(m, 0.78), o1 = along(m, 1.15)
  const cy = along(m, 0.48), r = Math.min(m.hw * 0.42, Math.abs(m.tip - m.neck) * 0.22)
  return (
    <g className="tg-surf" data-part="surfaces">
      {surfaces.includes('O') && <rect data-surface="O" x={m.cx - m.hw - 2} y={Math.min(o0, o1)} width={2 * m.hw + 4} height={Math.abs(o1 - o0)} />}
      {surfaces.includes('M') && <g data-surface="M">{side(upper)}</g>}
      {surfaces.includes('D') && <g data-surface="D">{side(!upper)}</g>}
      {surfaces.includes('B') && <ellipse data-surface="B" cx={m.cx} cy={cy} rx={r} ry={r * 1.1} />}
      {surfaces.includes('L') && <circle data-surface="L" className="tg-surf-ring" cx={m.cx} cy={cy} r={r * 1.55} />}
    </g>
  )
}

type Side = { art: ToothArt; /** Куда смотрит коронка: 1 — вниз (верхний зуб), −1 — вверх */ dir: 1 | -1 }

/** Уровень по оси зуба: 0 — шейка, плюс — к краю коронки, минус — к верхушке корня. */
const level = ({ art, dir }: Side, k: number) => art.neck + dir * k

/** Коронка до края эмали: он дугой — посередине зуба ниже, к соседям выше, как на картинке. */
function crownPath(s: Side): string {
  const { hw, tip, edge: [mid, arc] } = s.art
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

/** Точки далеко за рисунком: без них у окрашенной пломбы и коронки видна тонкая линия — по границе вырезанной области. */
const FAR = 'M-40 -40h.01v.01zM80 112h.01v.01z'

/** Металл винта с бликом; по плану — тем же красным, что вся несделанная работа. */
const METAL = { real: ['#74868c', '#f6f9fa', '#bccace', '#74868c'], plan: ['#c0402f', '#ffeae6', '#f0a396', '#c0402f'] }

type Pt = readonly [number, number]

/** Ось «между корнями» — для «К» у рисунка с несколькими корнями: средняя по точкам. */
function middlePath(paths: readonly (readonly Pt[])[]): Pt[] {
  const len = Math.min(...paths.map((p) => p.length))
  return Array.from({ length: len }, (_, i) => [
    paths.reduce((a, p) => a + p[i]![0], 0) / paths.length, paths.reduce((a, p) => a + p[i]![1], 0) / paths.length,
  ] as const)
}

/**
 * Сдвиг линии вбок (несколько каналов в одном корне): у камеры пульпы сходятся, в устье расходятся на `dx`,
 * к верхушке снова сближаются вдвое — корень там уже, а линии не должны выйти за его силуэт.
 */
function shiftPath(points: readonly Pt[], dx: number): Pt[] {
  if (!dx) return [...points]
  const dist = [0]
  for (let i = 1; i < points.length; i++) dist.push(dist[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]))
  const total = dist[dist.length - 1] || 1
  return points.map((p, i) => [p[0] + dx * Math.min(1, dist[i]! / 8) * (1 - 0.5 * (dist[i]! / total)), p[1]] as const)
}

/** Линия канала до уровня `y` (вдоль оси зуба): дальше — обрезаем с точной точкой на пересечении. */
function cutPath(points: readonly Pt[], y: number): Pt[] {
  const first = points[0]!, last = points[points.length - 1]!
  const dir = Math.sign(last[1] - first[1]) || 1
  const out: Pt[] = [first]
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!, prev = points[i - 1]!
    if ((p[1] - y) * dir <= 0) {
      out.push(p)
      continue
    }
    const t = (y - prev[1]) / (p[1] - prev[1] || 1)
    out.push([prev[0] + (p[0] - prev[0]) * t, y])
    break
  }
  return out
}

/** Сколько рисовать в длину (без РДЗ — до ~60 % корня от шейки): общая часть для рисунка и подписей. */
type CanalLine = { canal: Canal; d: string; end: Pt; measured: boolean; shared: boolean; root: number; apex: Pt }

function canalLines(number: number, m: ToothArt, canals: readonly Canal[]): CanalLine[] {
  const roots = m.canals
  const place = layoutCanals(number, canals, m.roots)
  return canals.map((canal, i) => {
    const { root, slot, of } = place[i]!
    const base = root < 0 ? middlePath(roots) : roots[root]!
    const apex = base[base.length - 1]![1]
    const depth = canalDepth(number, canal.lengthMm)
    const y = depth != null ? m.tip + (apex - m.tip) * depth : m.neck + (apex - m.neck) * 0.6
    const points = cutPath(shiftPath(base, (slot - (of - 1) / 2) * 3.6), y)
    return { canal, d: canalPath(points), end: points[points.length - 1]!, measured: depth != null, shared: of > 1, root, apex: base[base.length - 1]! }
  })
}

/**
 * Каналы с названиями и РДЗ (V332) — вместо общих каналов картинки: каждый в своём корне (по названию: МВ — мезиальный
 * щёчный и т. п.), длина — по РДЗ к типичной длине зуба (не дальше верхушки); РДЗ не измерена — пунктир до середины
 * корня. «Каналы запломбированы» — сплошной толстой линией, иначе (пульпа удалена) — пустой канал: контур.
 */
function NamedCanals({ lines, endo }: { lines: readonly CanalLine[]; endo: ToothEndo | null }) {
  const filled = endo === 'CANALS_FILLED'
  return (
    <g className="tg-canals" data-part="canal-lines" data-endo={filled ? 'CANALS_FILLED' : 'OPEN'}>
      {lines.map((l, i) => (
        <g key={i} data-canal={l.canal.name} data-measured={l.measured} className={l.shared ? 'shared' : undefined}>
          <path className="tg-cl" d={l.d} />
          {/* Пустой канал контуром — только когда линия в корне одна: рядом две контурные сливаются */}
          {!filled && l.measured && !l.shared && <path className="tg-cl-in" d={l.d} />}
        </g>
      ))}
    </g>
  )
}

/** Шаг подписей: ширина подписи «МВ2» / «20,5» и высота ряда (название + РДЗ). */
const LABEL_W = 12
const ROW_H = 11.5
/** Центры подписей по x — в пределах рисунка с полями viewBox. */
const LABEL_MIN = -4
const LABEL_MAX = 44

/**
 * Подписи «МВ / 20,5» у верхушки своего корня (крупный зуб в окне), владелец 2026-12-06: не высоко над зубом с длинными
 * выносками, а сразу за верхушкой — короткая выноска к концу линии канала. Каналы одного корня — рядом по горизонтали
 * (три — в один ряд, четыре и больше — по два; у края рисунка ряд сдвигается внутрь целиком); подписи разных корней не
 * налезают: занятое место в ряду — дальше от зуба. РДЗ не измерена — только название, без «—».
 */
function CanalLabels({ lines, upper, at }: { lines: readonly CanalLine[]; upper: boolean; at: (p: Pt) => Pt }) {
  // Корни по горизонтали, внутри корня — по порядку линий слева направо
  const byRoot = new Map<string, { l: CanalLine; end: Pt }[]>()
  for (const l of lines) {
    const apex = at(l.apex)
    const key = `${l.root}:${apex[0].toFixed(1)}`
    const list = byRoot.get(key) ?? []
    list.push({ l, end: at(l.end) })
    byRoot.set(key, list)
  }
  const groups = [...byRoot.values()].map((g) => ({ g: g.sort((a, b) => a.end[0] - b.end[0]), apex: at(g[0]!.l.apex) }))
    .sort((a, b) => a.apex[0] - b.apex[0])
  // Ряды: в каждом — занятые отрезки по x; подпись встаёт в первый ряд, где не налезает
  const rows: [number, number][][] = []
  const placed: { l: CanalLine; end: Pt; x: number; row: number; apexY: number }[] = []
  for (const { g, apex } of groups) {
    // Три канала в корне — в один ряд (блок сдвигается внутрь рисунка), четыре и больше — по два
    const perRow = g.length === 3 ? 3 : 2
    for (let start = 0, r = 0; start < g.length; start += perRow, r++) {
      const items = g.slice(start, start + perRow)
      let x0 = apex[0] - ((items.length - 1) / 2) * LABEL_W
      const xN = x0 + (items.length - 1) * LABEL_W
      if (x0 < LABEL_MIN) x0 = LABEL_MIN
      else if (xN > LABEL_MAX) x0 -= xN - LABEL_MAX
      const xs = items.map((_, k) => x0 + k * LABEL_W)
      // Ряд целиком: налезает на подписи другого корня — весь ряд дальше от зуба
      let row = r
      while (xs.some((x) => (rows[row] ?? []).some(([a, b]) => x + LABEL_W / 2 > a && x - LABEL_W / 2 < b))) row++
      xs.forEach((x, k) => {
        ;(rows[row] ??= []).push([x - LABEL_W / 2, x + LABEL_W / 2])
        placed.push({ l: items[k]!.l, end: items[k]!.end, x, row, apexY: apex[1] })
      })
    }
  }
  // Ряд один по высоте у всех корней: от самой дальней верхушки (подписи на одной линии читаются легче)
  const edge = upper ? Math.min(...placed.map((p) => p.apexY)) : Math.max(...placed.map((p) => p.apexY))
  return (
    <g className="tg-canal-labels" data-part="canal-labels">
      {placed.map(({ l, end, x, row, apexY }, i) => {
        const mm = l.canal.lengthMm != null ? formatMm(l.canal.lengthMm) : null
        // Верхний зуб: подписи над верхушкой, ряд 0 — ближе всего; нижний — под верхушкой
        const near = upper ? Math.max(-26, edge - 2.5 - row * ROW_H) : Math.min(H + 26, edge + 2.5 + row * ROW_H)
        const nameY = upper ? near - (mm ? 6.4 : 1) : near + 4.4
        const leadFrom = upper ? near : near - 0.5
        return (
          <g key={i} data-canal-label={l.canal.name}>
            {/* Выноска — к концу линии канала; РДЗ не измерена (линия до середины корня) — только до верхушки корня */}
            <path className="tg-canal-lead" d={`M${x} ${leadFrom}L${end[0]} ${l.measured ? end[1] : apexY}`} />
            <text x={x} y={nameY} textAnchor="middle"><tspan className="tg-canal-name">{l.canal.name}</tspan>
              {mm && <tspan className="tg-canal-mm" x={x} dy="5.4">{mm}</tspan>}</text>
          </g>
        )
      })}
    </g>
  )
}

export const ToothGlyph = memo(function ToothGlyph({ number, state: base = 'HEALTHY', surfaces, endo: baseEndo, canals: named, labels = false, className, work, planned = false, crop = false }: {
  number: number
  state?: ToothState
  surfaces?: readonly Surface[]
  /** Каналы (V296): пульпа удалена / каналы запломбированы — рисуются в корнях */
  endo?: ToothEndo | null
  /** Каналы с названиями и РДЗ (V332): есть — рисуем их (каждый в своём корне, длина по РДЗ) вместо общих каналов картинки */
  canals?: readonly Canal[] | null
  /** Подписи каналов «МВ 20,5» — у крупного зуба в окне зуба */
  labels?: boolean
  className?: string
  /** Работа по плану (planKinds): зуб рисуем «каким станет» — несделанное цветом плана, сделанное обычным цветом и ✓ */
  work?: ToothWork | null
  /** Зуб в плане — бирюзовый контур (лист плана) */
  planned?: boolean
  /** Только коронка — значок в подписях */
  crop?: boolean
}) {
  const ok = useTeethOk()
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const drawn = work ? afterPlan(base, baseEndo, work) : null
  const state = drawn?.state ?? base
  const endo = drawn ? drawn.endo : baseEndo
  const canals = endo && endo !== 'NONE' && hasCanals(state) ? endo : null
  if (!ok) return <ToothSchematic number={number} state={state} surfaces={surfaces} endo={canals} className={className} />

  const art = toothArt(number)
  const upper = isUpperTooth(number)
  const s: Side = { art, dir: upper ? 1 : -1 }
  const { hw, tip, neck, scale, outline } = art
  const lines = named?.length && hasCanals(state) ? canalLines(number, art, named) : null
  const parts = hasSurfaces(state) && surfaces?.length ? surfaces : null
  const implant = state === 'IMPLANT' ? fixture(s) : null
  const gone = state === 'MISSING'
  // Корня нет: имплант или зуб моста на месте удалённого
  const crownOnly = implant != null || (base === 'MISSING' && state === 'CROWN')
  const high = Math.abs(tip - neck)
  const on = (f: number) => level(s, high * f)
  const sx = (isMirrored(number) ? -1 : 1) * scale
  const url = (id: string) => `url(#${id}${uid})`
  const crown = crownPath(s)
  const cross = Math.min(hw, 11), tick = Math.min(1, hw / 8)
  const filling = state === 'FILLING' && !parts, caries = state === 'CARIES' && !parts
  const marked = parts != null || filling || caries || state === 'CROWN'
  const withLabels = labels && lines != null
  // Точка картинки → точка рисунка (то же зеркало и масштаб, что у группы): подписи не зеркалим
  const at = (p: Pt): Pt => [W / 2 + sx * (p[0] - W / 2), H / 2 + scale * (p[1] - H / 2)]
  const viewBox = crop ? `3 ${upper ? H - 40 : 6} 34 34` : withLabels ? `-10 ${upper ? -27 : 0} ${W + 20} ${H + 27}` : `0 0 ${W} ${H}`

  return (
    <svg className={`tooth-glyph real${withLabels ? ' labeled' : ''}${crop ? ' crop' : ''}${className ? ` ${className}` : ''}`} viewBox={viewBox}
      data-state={state} data-endo={canals ?? undefined} data-canals={lines?.length || undefined}
      data-plan={drawn?.parts.length ? drawn.parts.join(' ') : undefined} data-done={drawn?.done || undefined}
      data-shape={art.shape} data-primary={isPrimaryTooth(number) || undefined} aria-hidden="true" focusable="false">
      <defs>
        {(marked || canals || lines) && <clipPath id={`t${uid}`}><path d={outline + FAR} /></clipPath>}
        {(marked || crownOnly) && <clipPath id={`k${uid}`}><path d={crown} /></clipPath>}
        {/* Контур плана — только снаружи зуба */}
        {planned && <clipPath id={`o${uid}`}><path clipRule="evenodd" d={`M-20 -20H60V92H-20Z${outline}`} /></clipPath>}
        {caries && (
          <radialGradient id={`c${uid}`}>
            <stop offset="0" stopColor="#4a2a12" /><stop offset=".5" stopColor="#6f4319" stopOpacity=".95" /><stop offset="1" stopColor="#a3713c" stopOpacity="0" />
          </radialGradient>
        )}
        {implant && (
          <linearGradient id={`m${uid}`}>
            {METAL[drawn?.parts.includes('implant') ? 'plan' : 'real'].map((color, i) => <stop key={i} offset={[0, 0.3, 0.58, 1][i]} stopColor={color} />)}
          </linearGradient>
        )}
      </defs>
      {/* Зеркало и масштаб — вокруг середины рисунка (молочные мельче) */}
      <g transform={`translate(${W / 2} ${H / 2}) scale(${sx} ${scale}) translate(${-W / 2} ${-H / 2})`}>
        {planned && (
          <g className="tg-glow" data-part="glow">
            <g clipPath={crownOnly ? url('k') : undefined}><g clipPath={url('o')}>{[9, 6, 2.6].map((w) => <path key={w} d={outline} strokeWidth={w} />)}</g></g>
            {implant && [6, 2.6].map((w) => <path key={w} d={implant.body} strokeWidth={w} />)}
          </g>
        )}
        {implant && (
          <g data-part="implant"><path className="tg-screw" d={implant.body} fill={url('m')} /><path className="tg-thread" d={implant.threads} /></g>
        )}
        <g className="rt-body" data-part={gone ? 'missing' : 'tooth'} clipPath={crownOnly ? url('k') : undefined}>
          <image href={art.url} width={W} height={H} preserveAspectRatio="none" />
          {gone && <path className="tg-ghost" d={outline} />}
        </g>
        {marked && (
          <g className="rt-marks" clipPath={url('t')}>
            <g clipPath={url('k')}>
              {parts && <SurfaceMarks m={{ neck, tip, cx: CX, hw }} upper={upper} surfaces={parts} />}
              {caries && (
                <g data-part="caries" fill={url('c')}>
                  <ellipse cx={CX + hw * 0.2} cy={on(0.66)} rx={hw * 0.5} ry={high * 0.2} /><circle cx={CX - hw * 0.45} cy={on(0.82)} r={2.3} />
                </g>
              )}
              {filling && <ellipse className="tg-filling" data-part="filling" cx={CX} cy={on(0.98)} rx={hw * 0.72} ry={high * 0.3} />}
              {state === 'CROWN' && <path className="tg-crown-tint" data-part="crown-cap" d={crown} />}
            </g>
          </g>
        )}
        {/* Каналы — поверх пломбы и коронки: под ними они и есть */}
        {lines ? <g clipPath={url('t')}><NamedCanals lines={lines} endo={canals} /></g> : canals && (
          <g className="tg-endo" data-part={canals === 'CANALS_FILLED' ? 'canals-filled' : 'pulp-removed'} data-endo={canals} clipPath={url('t')}>
            {[0, 1].map((k) => art.canals.map((c, i) => <path key={`${k}${i}`} className={k ? undefined : 'halo'} d={canalPath(c)} />))}
          </g>
        )}
        {state === 'TREATING' && !parts && <circle className="tg-mark" data-part="treating" cx={CX} cy={on(0.55)} r="3" />}
        {drawn?.parts.includes('other') && <circle className="tg-plan-other" data-part="plan-other" cx={CX} cy={on(0.55)} r="3.8" />}
        {/* Удаление по плану — красный крест на коронке бледного зуба */}
        {drawn?.parts.includes('extract') && [0, 1].map((k) => (
          <path key={k} className={`tg-plan-extract${k ? '' : ' halo'}`} data-part={k ? 'plan-extract' : undefined}
            d={`M${CX - cross} ${on(0.02)}L${CX + cross} ${on(1.06)}M${CX + cross} ${on(0.02)}L${CX - cross} ${on(1.06)}`} />
        ))}
        {drawn?.done && (
          <g className="tg-done" data-part="done" transform={`translate(${CX} ${on(0.56)}) scale(${sx < 0 ? -tick : tick} ${tick})`}>
            <circle r="4.6" /><path d="M-2.2 .1l1.6 1.7 2.9-3.4" />
          </g>
        )}
      </g>
      {withLabels && <CanalLabels lines={lines} upper={upper} at={at} />}
    </svg>
  )
})

/**
 * Содержимое кнопки зуба в формуле: рисунок и номер FDI. Номера смотрят к линии смыкания —
 * у верхних зубов подпись под рисунком, у нижних над ним, как в бумажной формуле.
 *
 * @param ring кружок поверхностей под рисунком (медкарта, «На весь экран»): у каждого зуба, чтобы ряды
 *   стояли ровно; закрашен — где отмечены поверхности
 */
export function ToothFigure({ number, state, surfaces, endo, canals, ring = false, work }: {
  number: number; state?: ToothState; surfaces?: readonly Surface[]; endo?: ToothEndo | null; ring?: boolean
  /** Каналы с РДЗ (V332) — линиями в корнях */
  canals?: readonly Canal[] | null
  /** Работа по плану: зуб «каким станет» (planKinds) */
  work?: ToothWork | null
}) {
  const glyph = <ToothGlyph number={number} state={state} surfaces={surfaces} endo={endo} canals={canals} work={work} />
  const label = <span className="tooth-number">{number}</span>
  const circle = ring && (
    <SurfaceDiagram className="tooth-ring" number={number} value={hasSurfaces(state) ? (surfaces ?? []) : []} state={state} />
  )
  // Кружок — у линии смыкания, рядом с номером: верхние — под номером, нижние — над ним
  return isUpperTooth(number) ? <>{glyph}{label}{circle}</> : <>{circle}{label}{glyph}</>
}

/** Легенда карты: тот же рисунок зуба (первый моляр), что и в формуле. */
export function ToothLegendItem({ state, endo, label }: { state: ToothState; endo?: ToothEndo; label: string }) {
  return (
    <span className="tooth-legend-item">
      <ToothGlyph number={36} state={state} endo={endo} crop={!endo} className="mini" />
      {label}
    </span>
  )
}

/**
 * Легенда как на референсе: значки, а не рисунки — «Есть записи · Пломба · Пульпа удалена · Каналы запломбированы ·
 * По плану · В процессе». Те же цвета и формы, что в клетке зуба.
 */
export function ToothKeyItem({ kind, label, title }: {
  kind: 'records' | 'filling' | 'pulp' | 'canals' | 'rdz' | 'planned' | 'progress'; label: string; title?: string
}) {
  return (
    <span className="tooth-legend-item tooth-key" title={title}>
      <svg className={`tooth-key-icon ${kind}`} viewBox="0 0 16 10" aria-hidden="true" focusable="false">
        {kind === 'records' && <circle cx="8" cy="5" r="3" />}
        {kind === 'filling' && <rect x="5" y="2" width="6" height="6" rx="1.5" />}
        {kind === 'pulp' && <path d="M2 5H14" />}
        {kind === 'canals' && <path d="M3 5H13" />}
        {kind === 'rdz' && <><path d="M1 5H7" /><path className="dash" d="M10 5H16" /></>}
        {(kind === 'planned' || kind === 'progress') && <rect x="4.5" y="1.5" width="7" height="7" rx="1" />}
      </svg>
      {label}
    </span>
  )
}

/**
 * Уголки клетки зуба (как на референсе): слева сверху — квадрат плана (пустой — этап по плану, ещё не начат;
 * оранжевый — в процессе), справа сверху — синяя точка «у зуба есть записи» (история по визитам).
 */
export function ToothCorners({ plan, records }: { plan?: 'planned' | 'progress' | null; records?: boolean }) {
  return (
    <>
      {plan && <span aria-hidden="true" className={`tooth-corner-plan ${plan}`} data-plan={plan} />}
      {records && <span aria-hidden="true" className="tooth-corner-records" />}
    </>
  )
}

/**
 * «Схема зуба» в редакторе зуба: тот же рисунок крупно — сразу видно, что отмечено (состояние и поверхности меняются
 * вместе с кнопками, до сохранения).
 */
export function ToothPreview({ number, state, surfaces, endo, canals, caption = 'Схема зуба' }: {
  number: number; state?: ToothState; surfaces?: readonly Surface[]; endo?: ToothEndo | null
  /** Подпись под рисунком; null — без неё (под рисунком своя кнопка «Открыть зуб крупно») */
  caption?: string | null
  /** Каналы с РДЗ (V332) — крупно, с подписями «МВ 20,5» */
  canals?: readonly Canal[] | null
}) {
  const named = canals?.some((c) => c.name) && hasCanals(state) ? canals.filter((c) => c.name) : null
  return (
    // Для диктора — лишнее: состояние и поверхности он уже слышит на кнопках редактора
    <figure className={`tooth-preview${named ? ' with-canals' : ''}`} aria-hidden="true">
      <ToothGlyph number={number} state={state} surfaces={hasSurfaces(state) ? surfaces : undefined} endo={endo} canals={named} labels />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}

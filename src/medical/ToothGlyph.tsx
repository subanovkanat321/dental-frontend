import { memo, useId, type ReactNode } from 'react'

import { canalDepth, formatMm, layoutCanals, type Canal, type RootRole } from './canals'
import { isPrimaryTooth } from './dentition'
import { afterPlan, type ToothWork } from './planKinds'
import { SurfaceDiagram } from './SurfaceDiagram'
import { ToothSchematic } from './ToothSchematic'
import { hasCanals, hasSurfaces, type Surface, type ToothEndo, type ToothState } from './toothStates'
import {
  isMirrored, isUpperJaw as isUpperTooth, SIDE_CELL, SIDE_URL, SPRITE_CANALS, SPRITE_COUNT, SPRITE_META, spriteIndex, spriteScale, spriteShape,
  useSpritesOk,
} from './toothSprites'
import './toothGlyph.css'

/**
 * Зуб «как настоящий»: картинка из 3D-атласа (эмаль, тени, корни по типу зуба — scripts/tooth-sprites.mjs),
 * а состояние из карты — пометками поверх неё (SVG): кариес, пломба, коронка, имплант, «лечится», поверхности.
 * Пометки обрезаны по силуэту зуба (маска по прозрачности картинки) и по коронке — не вылезают на фон.
 *
 * Рисунок 40 × 72: верхний зуб — коронкой вниз (корни вверх), нижний — коронкой вверх, как в бумажной формуле.
 * Зубы чётных четвертей — зеркало картинки. Не загрузились картинки — схематичный зуб (ToothSchematic).
 */

const W = 40
const H = 72

/** Картинка формы из полосы: вложенный svg с viewBox на свою клетку обрезает соседей. */
export function Sprite({ index, className }: { index: number; className?: string }) {
  return (
    <svg className={className} x="0" y="0" width={W} height={H} viewBox={`${index * SIDE_CELL.w} 0 ${SIDE_CELL.w} ${SIDE_CELL.h}`}
      preserveAspectRatio="none">
      <image href={SIDE_URL} width={SIDE_CELL.w * SPRITE_COUNT} height={SIDE_CELL.h} />
    </svg>
  )
}

type Crown = { neck: number; tip: number; cx: number; hw: number }

/** Точка на оси коронки: f = 0 — шейка, 1 — режущий край или бугры. */
const along = (m: Crown, f: number) => m.neck + (m.tip - m.neck) * f

/**
 * Поверхности (V161) на виде сбоку: окклюзионная (режущий край) — полоса у края коронки, мезиальная и дистальная —
 * края коронки, вестибулярная — пятно посередине (эту сторону и видно), оральная — кольцо вокруг него.
 * Картинка верхнего зуба — 1-я четверть (мезиальная справа), нижнего — 3-я (мезиальная слева); зеркало — у группы.
 */
function SurfaceMarks({ m, upper, surfaces }: { m: Crown; upper: boolean; surfaces: readonly Surface[] }) {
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

/** Винт импланта вместо корня: тело с резьбой от шейки к верхушке, металл с бликом. */
export function ImplantScrew({ m, gradient }: { m: Crown; gradient: string }) {
  const dir = m.tip > m.neck ? -1 : 1 // куда растут корни: вверх у верхнего зуба, вниз у нижнего
  const len = 25
  const end = m.neck + dir * len
  const w = Math.max(3.4, m.hw * 0.5)
  const y0 = Math.min(m.neck, end), y1 = Math.max(m.neck, end)
  const threads = Array.from({ length: 6 }, (_, i) => {
    const y = m.neck + dir * (5 + i * 3.4)
    return `M${m.cx - w} ${y + 1}L${m.cx + w} ${y - 1}`
  }).join('')
  // Верхушка винта скруглена
  const apex = dir < 0 ? `M${m.cx - w} ${y1}L${m.cx - w} ${y0 + 3}Q${m.cx} ${y0 - 2} ${m.cx + w} ${y0 + 3}L${m.cx + w} ${y1}Z`
    : `M${m.cx - w} ${y0}L${m.cx - w} ${y1 - 3}Q${m.cx} ${y1 + 2} ${m.cx + w} ${y1 - 3}L${m.cx + w} ${y0}Z`
  return (
    <g data-part="implant">
      <path className="tg-screw" d={apex} fill={`url(#${gradient})`} />
      <path className="tg-thread" d={threads} />
      <rect className="tg-screw" x={m.cx - w * 0.75} y={Math.min(m.neck, m.neck + dir * 3)} width={w * 1.5} height={3} fill={`url(#${gradient})`} />
    </g>
  )
}

/** Ломаная по точкам канала — сглаженная (середины отрезков — квадратичные кривые), без углов на стыках полос. */
function canalPath(points: readonly (readonly [number, number])[]): string {
  if (points.length < 2) return ''
  let d = `M${points[0]![0]} ${points[0]![1]}`
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!, [nx, ny] = points[i + 1]!
    d += `Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`
  }
  const last = points[points.length - 1]!
  return `${d}L${last[0]} ${last[1]}`
}

/**
 * Каналы (V296) по корням этой картинки (SPRITE_CANALS — их считает scripts/tooth-sprites.mjs по самой модели):
 * «Пульпа удалена» — тонкая фиолетовая пунктирная линия по оси каждого канала, «Каналы запломбированы» — канал
 * сплошной толстой фиолетовой линией. Обрезаны по силуэту зуба.
 */
function Canals({ shape, endo }: { shape: keyof typeof SPRITE_CANALS; endo: ToothEndo }) {
  return (
    <g className="tg-endo" data-part={endo === 'CANALS_FILLED' ? 'canals-filled' : 'pulp-removed'} data-endo={endo}>
      {SPRITE_CANALS[shape].map((c, i) => <path key={i} d={canalPath(c)} />)}
    </g>
  )
}

type Pt = readonly [number, number]

/** Какой корень какой на картинке (порядок — как в SPRITE_CANALS): верхний зуб — 1-я четверть, мезиальная сторона справа; нижний — 3-я, мезиальная слева. */
const SPRITE_ROOTS: Record<keyof typeof SPRITE_CANALS, readonly RootRole[]> = {
  incisorUpperCentral: ['c'], incisorUpperLateral: ['c'], canineUpper: ['c'], premolarUpper: ['b', 'l'], molarUpper: ['p', 'db', 'mb'],
  incisorLower: ['c'], canineLower: ['c'], premolarLower: ['c'], molarLower: ['m', 'd'],
}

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

function canalLines(number: number, shape: keyof typeof SPRITE_CANALS, canals: readonly Canal[]): CanalLine[] {
  const m = SPRITE_META[shape]
  const roots = SPRITE_CANALS[shape]
  const place = layoutCanals(number, canals, SPRITE_ROOTS[shape])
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

export const ToothGlyph = memo(function ToothGlyph({ number, state: base = 'HEALTHY', surfaces, endo: baseEndo, canals: named, labels = false, className, work }: {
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
}) {
  const ok = useSpritesOk()
  const drawn = work ? afterPlan(base, baseEndo, work) : null
  const state = drawn?.state ?? base
  const endo = drawn ? drawn.endo : baseEndo
  const planParts = drawn?.parts.length ? drawn.parts.join(' ') : undefined
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const canals = endo && endo !== 'NONE' && hasCanals(state) ? endo : null
  const lines = named?.length && hasCanals(state) && ok ? canalLines(number, spriteShape(number), named) : null
  if (!ok) return <ToothSchematic number={number} state={state} surfaces={surfaces} endo={canals} className={className} />

  const shape = spriteShape(number)
  const m = SPRITE_META[shape]
  const upper = isUpperTooth(number)
  const scale = spriteScale(number)
  const sx = (isMirrored(number) ? -1 : 1) * scale
  // Зеркало и масштаб — вокруг середины рисунка (молочные мельче)
  const transform = `translate(${W / 2} ${H / 2}) scale(${sx} ${scale}) translate(${-W / 2} ${-H / 2})`
  const implant = state === 'IMPLANT'
  const parts = hasSurfaces(state) && surfaces?.length ? surfaces : null
  // Полоса коронки: от чуть ниже шейки до чуть дальше кончика
  const crownTop = Math.min(m.neck, m.tip) - 3, crownH = Math.abs(m.tip - m.neck) + 6
  const neckBand = upper ? { y: m.neck - 1.2, h: H } : { y: -1, h: m.neck + 2.2 }
  const marks: ReactNode[] = []
  if (parts) marks.push(<SurfaceMarks key="s" m={m} upper={upper} surfaces={parts} />)
  if (state === 'CARIES' && !parts) {
    marks.push(
      <g key="c" data-part="caries">
        <ellipse className="tg-caries" cx={m.cx + m.hw * 0.22} cy={along(m, 0.62)} rx={m.hw * 0.36} ry={Math.abs(m.tip - m.neck) * 0.15} />
        <circle className="tg-caries" cx={m.cx - m.hw * 0.42} cy={along(m, 0.82)} r={1.4} />
      </g>,
    )
  }
  if (state === 'FILLING' && !parts) {
    marks.push(<ellipse key="f" className="tg-filling" data-part="filling" cx={m.cx} cy={along(m, 0.98)} rx={m.hw * 0.78} ry={Math.abs(m.tip - m.neck) * 0.26} />)
  }
  if (state === 'CROWN') {
    marks.push(<rect key="k" className="tg-crown-tint" data-part="crown-cap" x="0" y={crownTop} width={W} height={crownH} />)
  }
  const masked = marks.length > 0 || canals != null || lines != null
  const withLabels = labels && lines != null
  // Точка картинки → точка рисунка (то же зеркало и масштаб, что у группы): подписи не зеркалим
  const at = (p: Pt): Pt => [W / 2 + sx * (p[0] - W / 2), H / 2 + scale * (p[1] - H / 2)]

  return (
    <svg className={`tooth-glyph real${withLabels ? ' labeled' : ''}${className ? ` ${className}` : ''}`}
      viewBox={withLabels ? `-10 ${upper ? -27 : 0} ${W + 20} ${H + 27}` : `0 0 ${W} ${H}`} data-state={state} data-endo={canals ?? undefined}
      data-canals={lines?.length || undefined} data-plan={planParts} data-done={drawn?.done || undefined}
      data-shape={shape} data-primary={isPrimaryTooth(number) || undefined} aria-hidden="true" focusable="false">
      <defs>
        {masked && (
          <mask id={`m${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H} style={{ maskType: 'alpha' }}>
            <Sprite index={spriteIndex(shape)} />
          </mask>
        )}
        {(masked || implant) && <clipPath id={`k${uid}`}><rect x="0" y={crownTop} width={W} height={crownH} /></clipPath>}
        {implant && <clipPath id={`n${uid}`}><rect x="0" y={neckBand.y} width={W} height={neckBand.h} /></clipPath>}
        {implant && (
          <linearGradient id={`g${uid}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--tooth-metal-line)" />
            <stop offset=".35" stopColor="#FFFFFF" />
            <stop offset=".6" stopColor="var(--tooth-metal)" />
            <stop offset="1" stopColor="var(--tooth-metal-line)" />
          </linearGradient>
        )}
      </defs>
      <g transform={transform}>
        {implant && <ImplantScrew m={m} gradient={`g${uid}`} />}
        <g className="rt-body" data-part="tooth" clipPath={implant ? `url(#n${uid})` : undefined}>
          <Sprite index={spriteIndex(shape)} />
        </g>
        {marks.length > 0 && <g className="rt-marks" mask={`url(#m${uid})`} clipPath={`url(#k${uid})`}>{marks}</g>}
        {/* Каналы — поверх пломбы и коронки: под ними они и есть */}
        {lines ? <g mask={`url(#m${uid})`}><NamedCanals lines={lines} endo={canals} /></g>
          : canals && <g mask={`url(#m${uid})`}><Canals shape={shape} endo={canals} /></g>}
        {state === 'CROWN' && (
          <path className="tg-crown-margin" d={`M${m.cx - m.hw * 1.05} ${m.neck}Q${m.cx} ${m.neck + (upper ? 2.4 : -2.4)} ${m.cx + m.hw * 1.05} ${m.neck}`} />
        )}
        {state === 'TREATING' && !parts && <circle className="tg-mark" data-part="treating" cx={m.cx} cy={along(m, 0.55)} r="3.4" />}
        {drawn?.parts.includes('other') && <circle className="tg-plan-other" data-part="plan-other" cx={m.cx} cy={along(m, 0.55)} r="4" />}
      </g>
      {/* Удаление по плану — красный крест поверх бледного зуба (не зеркалим: крест симметричен) */}
      {drawn?.parts.includes('extract') && (
        <path className="tg-plan-extract" data-part="plan-extract" d={`M7 ${crownTop}L33 ${crownTop + crownH}M33 ${crownTop}L7 ${crownTop + crownH}`} />
      )}
      {drawn?.done && (
        <g className="tg-done" data-part="done">
          <circle cx={34} cy={upper ? 66 : 6} r={5.2} />
          <path d={`M31.6 ${upper ? 66 : 6}l1.7 1.8 3.2-3.6`} />
        </g>
      )}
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
export function ToothFigure({ number, state, surfaces, endo, canals, ring = false, schematic = false, work }: {
  number: number; state?: ToothState; surfaces?: readonly Surface[]; endo?: ToothEndo | null; ring?: boolean
  /** Каналы с РДЗ (V332) — линиями в корнях */
  canals?: readonly Canal[] | null
  /** Прежний схематичный рисунок вместо «живого» — в плане лечения (владелец 2026-12-02: «в плане зубы были нормальные — верни») */
  schematic?: boolean
  /** Работа по плану: зуб «каким станет» (planKinds) */
  work?: ToothWork | null
}) {
  const drawn = schematic && work ? afterPlan(state, endo, work) : null
  const glyph = schematic
    ? <ToothSchematic number={number} state={drawn?.state ?? state} surfaces={surfaces} endo={drawn ? drawn.endo : endo} />
    : <ToothGlyph number={number} state={state} surfaces={surfaces} endo={endo} canals={canals} work={work} />
  const label = <span className="tooth-number">{number}</span>
  const circle = ring && (
    <SurfaceDiagram className="tooth-ring" number={number} value={hasSurfaces(state) ? (surfaces ?? []) : []} state={state} />
  )
  // Кружок — у линии смыкания, рядом с номером: верхние — под номером, нижние — над ним
  return isUpperTooth(number) ? <>{glyph}{label}{circle}</> : <>{circle}{label}{glyph}</>
}

/** Легенда карты: тот же рисунок зуба (первый моляр), что и в формуле. */
export function ToothLegendItem({ state, endo, label, schematic = false }: { state: ToothState; endo?: ToothEndo; label: string; schematic?: boolean }) {
  return (
    <span className="tooth-legend-item">
      {schematic ? <ToothSchematic number={36} state={state} endo={endo} className="mini" /> : <ToothGlyph number={36} state={state} endo={endo} className="mini" />}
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

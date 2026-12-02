import { memo, useId, type ReactNode } from 'react'

import { isPrimaryTooth } from './dentition'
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
function Sprite({ index, className }: { index: number; className?: string }) {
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
function Implant({ m, gradient }: { m: Crown; gradient: string }) {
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

export const ToothGlyph = memo(function ToothGlyph({ number, state = 'HEALTHY', surfaces, endo, className }: {
  number: number
  state?: ToothState
  surfaces?: readonly Surface[]
  /** Каналы (V296): пульпа удалена / каналы запломбированы — рисуются в корнях */
  endo?: ToothEndo | null
  className?: string
}) {
  const ok = useSpritesOk()
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const canals = endo && endo !== 'NONE' && hasCanals(state) ? endo : null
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
  const masked = marks.length > 0 || canals != null

  return (
    <svg className={`tooth-glyph real${className ? ` ${className}` : ''}`} viewBox={`0 0 ${W} ${H}`} data-state={state} data-endo={canals ?? undefined}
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
        {implant && <Implant m={m} gradient={`g${uid}`} />}
        <g className="rt-body" data-part="tooth" clipPath={implant ? `url(#n${uid})` : undefined}>
          <Sprite index={spriteIndex(shape)} />
        </g>
        {marks.length > 0 && <g className="rt-marks" mask={`url(#m${uid})`} clipPath={`url(#k${uid})`}>{marks}</g>}
        {/* Каналы — поверх пломбы и коронки: под ними они и есть */}
        {canals && <g mask={`url(#m${uid})`}><Canals shape={shape} endo={canals} /></g>}
        {state === 'CROWN' && (
          <path className="tg-crown-margin" d={`M${m.cx - m.hw * 1.05} ${m.neck}Q${m.cx} ${m.neck + (upper ? 2.4 : -2.4)} ${m.cx + m.hw * 1.05} ${m.neck}`} />
        )}
        {state === 'TREATING' && !parts && <circle className="tg-mark" data-part="treating" cx={m.cx} cy={along(m, 0.55)} r="3.4" />}
      </g>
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
export function ToothFigure({ number, state, surfaces, endo, ring = false, schematic = false }: {
  number: number; state?: ToothState; surfaces?: readonly Surface[]; endo?: ToothEndo | null; ring?: boolean
  /** Прежний схематичный рисунок вместо «живого» — в плане лечения (владелец 2026-12-02: «в плане зубы были нормальные — верни») */
  schematic?: boolean
}) {
  const glyph = schematic
    ? <ToothSchematic number={number} state={state} surfaces={surfaces} endo={endo} />
    : <ToothGlyph number={number} state={state} surfaces={surfaces} endo={endo} />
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
export function ToothKeyItem({ kind, label }: { kind: 'records' | 'filling' | 'pulp' | 'canals' | 'planned' | 'progress'; label: string }) {
  return (
    <span className="tooth-legend-item tooth-key">
      <svg className={`tooth-key-icon ${kind}`} viewBox="0 0 16 10" aria-hidden="true" focusable="false">
        {kind === 'records' && <circle cx="8" cy="5" r="3" />}
        {kind === 'filling' && <rect x="5" y="2" width="6" height="6" rx="1.5" />}
        {kind === 'pulp' && <path d="M2 5H14" />}
        {kind === 'canals' && <path d="M3 5H13" />}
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
export function ToothPreview({ number, state, surfaces, endo }: {
  number: number; state?: ToothState; surfaces?: readonly Surface[]; endo?: ToothEndo | null
}) {
  return (
    // Для диктора — лишнее: состояние и поверхности он уже слышит на кнопках редактора
    <figure className="tooth-preview" aria-hidden="true">
      <ToothGlyph number={number} state={state} surfaces={hasSurfaces(state) ? surfaces : undefined} endo={endo} />
      <figcaption>Схема зуба</figcaption>
    </figure>
  )
}

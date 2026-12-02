import { useId, type KeyboardEvent } from 'react'

import { SURFACES, surfaceLayout, surfaceLetter, surfaceName, surfacesText, type Side, type Surface, type ToothState } from './toothStates'
import { isMirrored, spriteIndex, spriteShape, SPRITE_COUNT, TOP_CELL, TOP_URL, useSpritesOk } from './toothSprites'
import './toothChart.css'

/**
 * Кружок из пяти поверхностей зуба, как в бумажной зубной формуле: центр — окклюзионная (у резцов и
 * клыков — режущий край), по кругу — мезиальная, дистальная, вестибулярная и оральная.
 *
 * Стороны — как на карте, где врач смотрит на пациента: вестибулярная всегда «наружу» от линии смыкания
 * (у верхних зубов — сверху, у нижних — снизу), мезиальная — к середине ряда (у правой стороны пациента —
 * справа на экране, у левой — слева). Без номера (несколько зубов сразу) — общая раскладка с буквами «О» и «Я/Н».
 */


const C = 50
const R = 46
const r = 19

function point(radius: number, deg: number): string {
  const a = (deg * Math.PI) / 180
  return `${(C + radius * Math.cos(a)).toFixed(2)} ${(C + radius * Math.sin(a)).toFixed(2)}`
}

/** Сектор кольца от угла from до to (по часовой, 0° — вправо). */
function sector(from: number, to: number): string {
  return `M${point(R, from)}A${R} ${R} 0 0 1 ${point(R, to)}L${point(r, to)}A${r} ${r} 0 0 0 ${point(r, from)}Z`
}

const SECTORS: Record<Side, { d: string; label: [number, number] }> = {
  top: { d: sector(225, 315), label: [50, 18] },
  right: { d: sector(315, 405), label: [82, 50] },
  bottom: { d: sector(45, 135), label: [50, 82] },
  left: { d: sector(135, 225), label: [18, 50] },
}

/**
 * @param value отмеченные поверхности
 * @param onChange есть — кружок можно нажимать (выбор поверхностей); нет — только показывает
 * @param state цвет отмеченных — как у состояния на рисунке зуба (кариес, пломба, лечится)
 */
export function SurfaceDiagram({ number, value, onChange, state, className, label }: {
  number?: number
  value: readonly Surface[]
  onChange?: (next: Surface[]) => void
  state?: ToothState | null
  className?: string
  label?: string
}) {
  const layout = surfaceLayout(number)
  const toggle = (s: Surface) => {
    if (!onChange) return
    const on = value.includes(s)
    onChange(SURFACES.filter((x) => (x === s ? !on : value.includes(x))))
  }
  const onKey = (s: Surface) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      toggle(s)
    }
  }
  const interactive = Boolean(onChange)
  const spritesOk = useSpritesOk()
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  // В редакторе зуба под кружком — сам зуб сверху (жевательная поверхность из 3D-атласа), части кружка поверх него
  const photo = interactive && spritesOk
  const part = (s: Surface, d: string | null, at: [number, number]) => {
    const on = value.includes(s)
    const shape = d ? <path className="sd-seg" d={d} /> : <circle className="sd-seg" cx={C} cy={C} r={r} />
    const letter = interactive && <text className="sd-letter" x={at[0]} y={at[1]} dominantBaseline="central" textAnchor="middle">{surfaceLetter(s, number)}</text>
    return interactive ? (
      <g key={s} role="button" tabIndex={0} aria-pressed={on} data-surface={s} data-on={on || undefined}
        aria-label={`${surfaceName(s, number)} (${surfaceLetter(s, number)})`}
        onClick={() => toggle(s)} onKeyDown={onKey(s)}>
        <title>{surfaceName(s, number)}</title>
        {shape}{letter}
      </g>
    ) : (
      <g key={s} data-surface={s} data-on={on || undefined}>{shape}</g>
    )
  }
  const text = number != null ? surfacesText(number, value) : value.map((s) => surfaceLetter(s)).join('')
  return (
    <svg className={`surface-diagram${interactive ? ' interactive' : ''}${photo ? ' photo' : ''}${className ? ` ${className}` : ''}`} viewBox="0 0 100 100"
      data-state={state ?? undefined} role={interactive ? 'group' : undefined}
      aria-label={interactive ? (label ?? 'Поверхности зуба') : undefined} aria-hidden={interactive ? undefined : true}
      focusable="false" data-text={text || undefined}>
      {photo && <Occlusal number={number} clip={`o${uid}`} />}
      {(Object.keys(SECTORS) as Side[]).map((side) => part(layout[side], SECTORS[side].d, SECTORS[side].label))}
      {part('O', null, [C, C])}
    </svg>
  )
}

/**
 * Зуб «сверху» под кружком: картинка жевательной поверхности, повёрнутая как кружок — щёчная сторона наружу от линии
 * смыкания, мезиальная к середине ряда (картинка — 1-я четверть у верхних и 3-я у нижних, чётные — зеркало).
 * Без номера (несколько зубов) — верхний моляр, как общая раскладка кружка.
 */
function Occlusal({ number, clip }: { number?: number; clip: string }) {
  const n = number ?? 16
  const flip = isMirrored(n)
  return (
    <g data-part="occlusal">
      <clipPath id={clip}><circle cx={C} cy={C} r={R} /></clipPath>
      <circle className="sd-bg" cx={C} cy={C} r={R} />
      <g clipPath={`url(#${clip})`} transform={flip ? `translate(${2 * C} 0) scale(-1 1)` : undefined}>
        <svg x={C - R} y={C - R} width={2 * R} height={2 * R} viewBox={`${spriteIndex(spriteShape(n)) * TOP_CELL} 0 ${TOP_CELL} ${TOP_CELL}`}
          preserveAspectRatio="none">
          <image href={TOP_URL} width={TOP_CELL * SPRITE_COUNT} height={TOP_CELL} />
        </svg>
      </g>
    </g>
  )
}

/** Выбор поверхностей в редакторе зуба: кружок и запись «Отмечено: МО» рядом. */
export function SurfacePicker({ number, value, onChange, state }: {
  number?: number
  value: Surface[]
  onChange: (next: Surface[]) => void
  state?: ToothState | null
}) {
  const text = number != null ? surfacesText(number, value) : value.map((s) => surfaceLetter(s)).join(', ')
  return (
    <div className="surface-picker">
      <SurfaceDiagram number={number} value={value} onChange={onChange} state={state}
        label={number != null ? `Поверхности зуба ${number}` : 'Поверхности выбранных зубов'} />
      <div className="surface-picker-text">
        <span className="field-label">Поверхности — необязательно</span>
        <span className="hint small" aria-live="polite">
          {text ? <>Отмечено: <b className="num">{text}</b></> : 'Не отмечены — весь зуб. Нажмите на части кружка.'}
        </span>
        {value.length > 0 && <button type="button" className="link" onClick={() => onChange([])}>Снять поверхности</button>}
      </div>
    </div>
  )
}

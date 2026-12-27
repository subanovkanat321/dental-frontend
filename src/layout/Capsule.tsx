import type { CSSProperties, ReactNode } from 'react'

import './capsule.css'

/** Идёт как надо — цвет программы; отстаёт — мягкий тёплый (не красный: не стыдим); выполнено — зелёный. */
export type CapsuleTone = 'accent' | 'behind' | 'done'

/** `--p` — сколько залито: заливка сдвигается на недостающее (capsule.css). Больше 100% — полная, 0 — пустая. */
function fill(percent: number) {
  if (!(percent > 0)) return null
  const full = percent >= 100
  return <span className="capsule-fill" data-full={full || undefined} style={full ? undefined : ({ '--p': `${percent}%` } as CSSProperties)} />
}

/**
 * «Капсула» — одна полоса прогресса на весь Tish (2026-12-27, владелец: «цель врачей и такие штуки можно так сделать?» — и
 * снимок с балансом кешбэка): стеклянная дорожка, мягкая заливка без резкого края и вывод словами внутри. Раньше у каждого
 * раздела была своя тонкая полоска со своими стилями.
 *
 * @param label что это за прогресс и сколько — для экранной читалки («Приёмы: 10 из 40»)
 * @param now сколько сделано, если шкала не в процентах (вместе с max: «посчитано 12 из 40»)
 * @param mark отметка на шкале («где надо быть сегодня», «куда приведёт прогноз»): процент и подсказка при наведении
 * @param children фраза внутри; без неё — тонкая полоса (size="sm")
 */
export function Capsule({ percent, label, tone = 'accent', size = 'md', now, max = 100, mark, children }: {
  percent: number
  label: string
  tone?: CapsuleTone
  size?: 'lg' | 'md' | 'sm'
  now?: number
  max?: number
  mark?: { at: number; title: string }
  children?: ReactNode
}) {
  return (
    <span className="capsule" data-size={size} data-tone={tone} title={mark?.title}>
      <span className="capsule-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max}
        aria-valuenow={now ?? Math.max(0, Math.min(max, Math.round(percent)))}>
        {fill(percent)}
      </span>
      {mark && <i className="capsule-mark" style={{ '--at': `${mark.at}%` } as CSSProperties} aria-hidden="true" />}
      {children != null && <span className="capsule-text">{children}</span>}
    </span>
  )
}

/** «Капля» — процент кружком, наполненным снизу: общий итог рядом с именем, где для полосы нет места. */
export function CapsuleDrop({ percent, label, tone = 'accent' }: { percent: number; label: string; tone?: CapsuleTone }) {
  const full = percent >= 100
  return (
    <span className="cap-drop" data-tone={tone} role="img" aria-label={`${label}: ${percent}%`}>
      <span className="cap-drop-glass" aria-hidden="true">
        {percent > 0 && <span data-full={full || undefined} style={full ? undefined : ({ '--p': `${percent}%` } as CSSProperties)} />}
      </span>
      <b className="num">{percent}<small>%</small></b>
    </span>
  )
}

/** Строка под капсулой; mark — это число стоит на шкале засечками, перед подписью рисуем такие же. */
export type PlateRow = { label: string; value: ReactNode; mark?: boolean }

/**
 * Итог одной цели, как счёт в банке: сверху — что это, число крупно (единица — мельче), подпись, капсула с выводом, ниже —
 * строки «что — сколько». На телефоне — столбиком по центру; wide — на компьютере число слева, капсула справа.
 */
export function GoalPlate({ over, value, unit, caption, tone = 'accent', wide = false, rows = [], rowsLabel, children, foot }: {
  over?: ReactNode
  /** Число или уже отформатированная сумма («1 860 000»): длинная — шрифтом поменьше, чтобы влезла на телефон */
  value: string | number
  unit: string
  caption?: ReactNode
  tone?: CapsuleTone
  wide?: boolean
  rows?: PlateRow[]
  rowsLabel?: string
  children?: ReactNode
  foot?: ReactNode
}) {
  return (
    <div className={`goal-plate${wide ? ' wide' : ''}`} data-tone={tone}>
      <div className="goal-plate-head">
        {over && <span className="goal-plate-over">{over}</span>}
        <b className="goal-plate-num num" data-long={String(value).length > 5 || undefined}>{value}<small>{unit}</small></b>
        {caption && <span className="goal-plate-caption">{caption}</span>}
      </div>
      <div className="goal-plate-body">
        {children}
        {rows.length > 0 && (
          <dl className="goal-plate-rows" aria-label={rowsLabel}>
            {rows.map((r) => (
              <div key={r.label}><dt>{r.mark && <i className="capsule-mark-sample" aria-hidden="true" />}{r.label}</dt><dd>{r.value}</dd></div>
            ))}
          </dl>
        )}
        {foot}
      </div>
    </div>
  )
}

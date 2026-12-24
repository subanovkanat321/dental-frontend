import './charts.css'

import type { ReactNode } from 'react'

import { changeOf } from '../lib/compare'
import { useCountUp } from '../lib/useCountUp'
import { somText } from '../lib/time'

/** Мини-график под числом: форма периода, без осей — точные суммы по дням есть в «Выручка по дням». */
export function SparkLine({ values }: { values: number[] }) {
  if (values.length < 2 || !values.some((v) => v > 0)) return null
  const max = Math.max(...values)
  const points = values.map((v, k) => `${((k / (values.length - 1)) * 100).toFixed(2)},${(38 - (v / max) * 36).toFixed(2)}`)
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none">
      <polygon className="wash" points={`0,40 ${points.join(' ')} 100,40`} />
      <polyline className="line" points={points.join(' ')} />
    </svg>
  )
}

export function SparkBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values)
  if (!values.some((v) => v > 0)) return null
  return (
    <div className="kpi-cols">
      {values.map((v, k) => <span key={k} className={v ? undefined : 'zero'} style={{ height: v ? `${(v / max) * 100}%` : 2 }} />)}
    </div>
  )
}

/** Показатель: название, крупное число, сравнение с прошлым таким же периодом (если есть) и мини-график. */
export function Kpi({ name, value, som = false, was, note, children }: {
  name: string
  /** null — ещё грузится или не посчитать */
  value: number | null
  som?: boolean
  was?: number | null
  note?: string
  children?: ReactNode
}) {
  const shown = useCountUp(value ?? 0)
  const change = value != null && was != null ? changeOf(value, was) : null
  return (
    <div className="kpi" role="group" aria-label={name}>
      <span className="kpi-name">{name}</span>
      <b className="kpi-value">{value == null ? '—' : som ? somText(shown) : shown}</b>
      <span className="kpi-note">{change ? <><span className={`tone-${change.tone}`}>{change.text}</span>{note ? ` ${note}` : ''}</> : note ?? '\u00a0'}</span>
      {children && <div className="kpi-plot" aria-hidden="true">{children}</div>}
    </div>
  )
}

import type { ReactNode } from 'react'

import { somText } from '../lib/time'
import type { Expense } from './api'
import { dayText } from './text'

/** Расход на техника, у которого нет работы: сумма, день, комментарий врача и «Завести работу» (форма уже заполнена по расходу). */
export function ExpenseLine({ expense: x, showPatient = false, onWork, children }: {
  expense: Expense
  showPatient?: boolean
  onWork: () => void
  /** Ещё действия строки: карандаш */
  children?: ReactNode
}) {
  const about = [showPatient && x.patient ? x.patient : null, x.comment ? `«${x.comment}»` : null].filter(Boolean).join(' · ')
  return (
    <>
      <span className="lab-line-what">
        <span><strong className="num">{somText(x.amountSom)}</strong>{x.spentOn && <span className="hint"> · {dayText(x.spentOn)}</span>}</span>
        {about && <span className="hint">{about}</span>}
      </span>
      <button type="button" className="btn small" onClick={onWork} aria-label={`Завести работу: ${somText(x.amountSom)}${x.comment ? `, ${x.comment}` : ''}`}>Завести работу</button>
      {children}
    </>
  )
}

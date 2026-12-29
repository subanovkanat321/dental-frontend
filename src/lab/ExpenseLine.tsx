import { somText } from '../lib/time'
import type { Expense } from './api'
import { dayText } from './text'

/** Расход на техника, у которого нет заказа: сумма, день, комментарий врача и «Сделать заказом» (форма уже заполнена по расходу). */
export function ExpenseLine({ expense: x, showPatient = false, onWork }: {
  expense: Expense
  showPatient?: boolean
  onWork: () => void
}) {
  const about = [showPatient && x.patient ? x.patient : null, x.spentOn ? dayText(x.spentOn) : null, x.comment ? `«${x.comment}»` : null].filter(Boolean).join(' · ')
  return (
    <>
      <span className="lab-line-what">
        <strong className="num">{somText(x.amountSom)}</strong>{' '}
        {about && <span className="hint">{about}</span>}
      </span>
      <button type="button" className="btn small" onClick={onWork} aria-label={`Сделать заказом: ${somText(x.amountSom)}${x.comment ? `, ${x.comment}` : ''}`}>Сделать заказом</button>
    </>
  )
}

import { somText } from '../lib/time'
import type { Expense } from './api'
import { dayText } from './text'

/**
 * Расход на техника, у которого нет заказа: сумма, статья, день, комментарий врача. «Сделать заказом» — форма уже заполнена по
 * расходу; «Не на техника» — статья похожа, а работы за расходом нет: из списка уходит, расход остаётся.
 */
export function ExpenseLine({ expense: x, showPatient = false, busy = false, onWork, onNot }: {
  expense: Expense
  showPatient?: boolean
  busy?: boolean
  onWork: () => void
  onNot: () => void
}) {
  const about = [showPatient && x.patient ? x.patient : null, x.spentOn ? dayText(x.spentOn) : null, x.comment ? `«${x.comment}»` : null].filter(Boolean).join(' · ')
  const name = `${somText(x.amountSom)}${x.comment ? `, ${x.comment}` : ''}`
  return (
    <>
      <span className="lab-line-what">
        <span><strong className="num">{somText(x.amountSom)}</strong> {x.category}</span>
        {about && <span className="hint">{about}</span>}
      </span>
      <span className="lab-line-acts">
        <button type="button" className="btn small" onClick={onWork} aria-label={`Сделать заказом: ${name}`}>Сделать заказом</button>
        <button type="button" className="link" disabled={busy} onClick={onNot} aria-label={`Не на техника: ${name}`}>Не на техника</button>
      </span>
    </>
  )
}

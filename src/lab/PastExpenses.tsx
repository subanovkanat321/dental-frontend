import { useState } from 'react'

import type { Schemas } from '../api/client'
import { usePatientExpenses } from '../cash/expenses'
import { somText } from '../lib/time'
import type { TaskPatient } from '../tasks/TaskDialog'
import type { Expense, LabOrder } from './api'
import { ExpenseLine } from './ExpenseLine'
import { orderFrom, withoutWork } from './fromExpense'
import { LabOrderDialog } from './LabOrderDialog'
import { dayText } from './text'
import { useNotTechnician } from './useNotTechnician'

/** Блок открыт всегда — длинный список прежних расходов карточку не растягивает. */
const SHOWN = 2

/**
 * Расходы за пациента, записанные до того, как цена стала частью заказа (2026-12-28): под его заказами в карточке приёма и пациента.
 * У расхода на техника — «Сделать заказом», прочие статьи — только строкой: правят их в «Кассе». Таких нет — нет и блока.
 */
export function PastExpenses({ me, patient, doctorId, orders, canOrder }: {
  me: Schemas['BookingViewsMe']
  patient: TaskPatient
  doctorId?: number
  /** Все заказы пациента: расход с заказом виден ценой заказа; ещё не загрузились — ждём */
  orders?: readonly LabOrder[]
  canOrder: boolean
}) {
  const spent = usePatientExpenses(patient.id)
  const notTech = useNotTechnician()
  const [making, setMaking] = useState<Expense | null>(null)
  const [all, setAll] = useState(false)
  if (!orders || !spent.data) return null
  const linked = new Set(orders.map((o) => o.expenseId))
  const loose = withoutWork(spent.data, orders)
  const before = spent.data.filter((x) => !linked.has(x.id))
  if (!before.length && !making) return null
  return (
    <div className="tech-loose">
      <p className="hint small">Расходы, записанные раньше. Исправить — в «Кассе».</p>
      <ul className="lab-lines" aria-label="Расходы, записанные раньше">
        {(all ? before : before.slice(0, SHOWN)).map((x) => (
          <li key={x.id}>
            {canOrder && loose.includes(x) ? <ExpenseLine expense={x} busy={notTech.busy} onWork={() => setMaking(x)} onNot={() => notTech.mark(x)} /> : (
              <span className="lab-line-what">
                <span><strong className="num">{somText(x.amountSom)}</strong> {x.category}</span>
                <span className="hint">{[x.spentOn && dayText(x.spentOn), x.comment && `«${x.comment}»`].filter(Boolean).join(' · ')}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {before.length > SHOWN && !all && <button type="button" className="link tech-more" onClick={() => setAll(true)}>Показать все: {before.length}</button>}
      {notTech.notice}
      {making && <LabOrderDialog me={me} preset={orderFrom(making, patient, doctorId)} onClose={() => setMaking(null)} />}
    </div>
  )
}

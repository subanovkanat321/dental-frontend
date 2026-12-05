import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { ExpenseEdit } from '../lib/ExpenseEdit'
import { monthRange, shortDate, somText, todayIn } from '../lib/time'
import { seesAllMoney } from '../lib/roles'
import { ExpenseDialog } from './ExpenseDialog'

type Me = Schemas['BookingViewsMe']

/** День расхода по умолчанию: в текущем месяце — сегодня, в прошедшем — его последний день (расход попадёт в этот месяц). */
function dayFor(month: string): string {
  const today = todayIn()
  return month === today.slice(0, 7) ? today : monthRange(month).to
}

/**
 * «Мои расходы −N сом» врача за месяц (или «Расходы врача» у руководителя): строка с суммой, по нажатию — список с
 * исправлением (ExpenseEdit), и кнопка «＋ Мой расход» — короткое окно (ExpenseDialog с mine). Только расходы, записанные
 * на этого врача, без общих с долями (их доля — отдельной строкой «Чистыми»). Врач видит и меняет свои — сервер
 * отдаёт врачу только его расходы и не даст изменить чужой; руководитель — любого врача.
 * @param effect что делает расход с деньгами этого врача — тихой строкой под списком
 */
export function DoctorExpenses({ me, doctorId, doctorName, month, effect }: {
  me: Me
  doctorId: number
  doctorName: string
  month: string
  effect?: string
}) {
  const own = me.doctorId === doctorId
  const allowed = own || seesAllMoney(me)
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const range = monthRange(month)
  const list = useQuery({
    queryKey: ['expenses', month, doctorId],
    queryFn: () => unwrap(api.GET('/api/expenses', { params: { query: { ...range, doctorId } } })),
    enabled: allowed,
  })
  if (!allowed) return null
  const rows = (list.data ?? []).filter((x) => x.doctorId === doctorId && !x.splitKey)
    .sort((a, b) => (b.spentOn ?? '').localeCompare(a.spentOn ?? '') || b.id - a.id)
  const total = rows.reduce((s, x) => s + x.amountSom, 0)
  const title = own ? 'Мои расходы' : 'Расходы врача'
  return (
    <div className="doctor-expenses" aria-label={`${title}: ${doctorName}`}>
      <div className="doctor-expenses-line">
        {rows.length ? (
          <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {title} <b className="num">−{somText(total)}</b> · {rows.length} {open ? '▴' : '▾'}
          </button>
        ) : <span className="hint">{title}: {list.isPending ? '…' : 'нет за этот месяц'}</span>}
        <button type="button" className="btn small" onClick={() => setAdding(true)}>{own ? '＋ Мой расход' : '＋ Расход врача'}</button>
      </div>
      {open && rows.length > 0 && (
        <ul className="doctor-expenses-list" aria-label={`${title} за месяц`}>
          {rows.map((x) => (
            <li key={x.id}>
              <div className="doctor-expense-row">
                <span className="nowrap hint">{x.spentOn ? shortDate(`${x.spentOn}T12:00:00Z`) : ''}</span>
                <span className="doctor-expense-what">{x.category}{x.comment ? <span className="hint"> · {x.comment}</span> : null}</span>
                <span className="num nowrap">−{somText(x.amountSom)}</span>
                <button type="button" className="btn small ghost" aria-label={`Исправить расход: ${x.category} ${x.amountSom}`}
                  onClick={() => setEditing(editing === x.id ? null : x.id)}>✎</button>
              </div>
              {editing === x.id && <ExpenseEdit expense={x} onDone={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
      )}
      {effect && <p className="hint small">{effect}</p>}
      {adding && <ExpenseDialog me={me} doctorId={doctorId} mine={{ name: doctorName }} day={dayFor(month)} onClose={() => setAdding(false)} />}
    </div>
  )
}

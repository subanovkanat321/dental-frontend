import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import type { Schemas } from '../api/client'
import { useBack } from '../lib/back'
import { useSwipeDown } from '../layout/useSwipeDown'
import { ExpenseForm, QuickExpenseForm } from './ExpenseForm'

type Me = Schemas['BookingViewsMe']

/**
 * «＋ Расход» из «Касса → Деньги»: та же форма, что в «Расходах», окном — записать расход, не уходя из
 * кассы. С `mine` — «＋ Мой расход» из «Мой заработок» и «Зарплаты»: короткая форма на одного врача. Компьютер — окно по центру, телефон — лист снизу (как окно подтверждения, layout/Confirm.tsx).
 */
export function ExpenseDialog({ me, doctorId, fromCash, day, mine, onClose }: {
  me: Me
  doctorId?: number | null
  /** «＋ Мой расход» / «＋ Расход врача»: короткая форма (сумма, на что, дата) на этого врача — doctorId обязателен */
  mine?: { name: string } | null
  /** «＋ Расход из кассы» из «Кассы дня»: отметка «Из кассы наличными» и дата — этот день */
  fromCash?: boolean
  day?: string
  onClose: () => void
}) {
  useBack(onClose)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLElement>('input[type="number"]')?.focus()
    return () => back?.focus?.()
  }, [])
  const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches
  useSwipeDown(box, phone ? onClose : null)
  return createPortal(
    <div className="ui-select-backdrop confirm-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="expense-dialog-title" className={phone ? 'confirm expense-dialog sheet' : 'confirm expense-dialog'}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}>
        <div className="block-head">
          <h2 id="expense-dialog-title">{mine ? (me.doctorId === doctorId ? 'Мой расход' : `Расход врача · ${mine.name}`) : fromCash ? 'Расход из кассы' : 'Новый расход'}</h2>
          <button type="button" className="btn ghost small" aria-label="Закрыть" onClick={onClose}>✕</button>
        </div>
        {mine && doctorId != null ? (
          <>
            <QuickExpenseForm me={me} doctorId={doctorId} day={day} onDone={onClose} />
            <p className="hint small">Запишется на {me.doctorId === doctorId ? 'вас' : 'врача'} и вычтется из «Чистыми за месяц». Все расходы — «Касса» → «Расходы».</p>
          </>
        ) : (
          <>
            <ExpenseForm me={me} doctorId={doctorId} fromCash={fromCash} day={day} onDone={onClose} />
            <p className="hint small">Все расходы и общие расходы клиники с долями врачей — в «Касса» → «Расходы».</p>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

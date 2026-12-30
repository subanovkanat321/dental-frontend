import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrap, type ApiError } from '../api/client'
import { refreshExpenses } from '../cash/expenses'
import { somText } from '../lib/time'
import { LAB, type Expense } from './api'

/** «Не на техника» у расхода без заказа: сам расход не меняется, нажали по ошибке — «Вернуть» прямо под списком. */
export function useNotTechnician() {
  const client = useQueryClient()
  const [last, setLast] = useState<Expense | null>(null)
  const save = useMutation<unknown, ApiError, { expense: Expense; not: boolean }>({
    mutationFn: ({ expense, not }) => unwrap(api.PUT('/api/lab-orders/expenses/{expenseId}/not-technician', { params: { path: { expenseId: expense.id! } }, body: { not } })),
    onSuccess: (_, { expense, not }) => {
      setLast(not ? expense : null)
      void client.invalidateQueries({ queryKey: LAB })
      refreshExpenses(client)
    },
  })
  const notice = save.error ? <p className="error" role="alert">{save.error.message}</p> : last && (
    <p className="hint" role="status">
      Убрали из списка: {somText(last.amountSom)}. Расход остался в «Расходах».{' '}
      <button type="button" className="link" disabled={save.isPending} onClick={() => save.mutate({ expense: last, not: false })}>Вернуть</button>
    </p>
  )
  return { mark: (expense: Expense) => save.mutate({ expense, not: true }), busy: save.isPending, notice }
}

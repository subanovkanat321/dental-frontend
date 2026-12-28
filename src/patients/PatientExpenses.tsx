import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ExpenseEdit } from '../lib/ExpenseEdit'
import { CategoryPick, ExpenseOwner } from '../cash/ExpenseForm'
import { LAB_CATEGORY, ownerDoctorId, refreshExpenses, useExpenseOwner } from '../cash/expenses'
import { shortDate, somText, todayIn } from '../lib/time'
import { EditButton } from '../layout/EditButton'

type Me = Schemas['BookingViewsMe']

/**
 * Другие расходы по пациенту — не на техника: доставка, материалы под заказ. Список и тихая ссылка с короткой формой: сумма, статья,
 * комментарий. Расход попадает в «Кассу → Расходы». «Чей расход» видно в форме ({@link ExpenseOwner}): руководитель выбирает (по
 * умолчанию врач приёма), врач — на себя; права проверяет сервер. Работу техника заводят выше — «＋ Работа технику»
 * ({@link PatientTechnician}): статьи «Зуботехническая лаборатория» здесь нет.
 */
export function OtherExpenses({ patient, me, doctorId, items }: {
  patient: { id: number }
  me: Me
  /** Врач приёма: из карточки приёма расход записывается на него (админ); иначе — на себя. */
  doctorId?: number
  items: Schemas['ExpensesExpense'][]
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  // Ошиблись — «изменить» у строки: сумма, статья, дата, комментарий или удалить
  const [editing, setEditing] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [other, setOther] = useState('')
  const [comment, setComment] = useState('')
  const [owner, setOwner] = useExpenseOwner(doctorId ?? me.doctorId)
  const add = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/expenses', {
      body: {
        spentOn: todayIn(), amountSom: Number(amount), category: category === '*' ? other.trim() : category, comment: comment.trim() || undefined,
        patientId: patient.id, doctorId: ownerDoctorId(me, owner),
      },
    })),
    onSuccess: () => {
      refreshExpenses(client)
      setOpen(false)
      setAmount('')
      setComment('')
      setOther('')
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.mutate()
  }
  return (
    <div className="patient-expenses">
      {items.length > 0 && (
        <>
          <p className="hint small">Другие расходы по пациенту: <b className="num">{somText(items.reduce((sum, x) => sum + x.amountSom, 0))}</b></p>
          <ul className="lab-lines" aria-label="Другие расходы по пациенту">
            {items.map((x) => (
              <li key={x.id}>
                {editing === x.id ? <ExpenseEdit expense={x} onDone={() => setEditing(null)} /> : (
                  <>
                    <span className="lab-line-what">
                      <span>{x.category} · <b className="num">{somText(x.amountSom)}</b>{x.spentOn && <span className="hint"> · {shortDate(`${x.spentOn}T12:00:00Z`)}</span>}</span>
                      {x.comment && <span className="hint">{x.comment}</span>}
                    </span>
                    <EditButton label={`Изменить расход: ${x.category}`} onClick={() => setEditing(x.id)} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {open ? (
        <form className="form sub-form" aria-label="Другой расход по пациенту" onSubmit={submit}>
          <label className="field"><span>Сумма, сом</span>
            <input type="number" min={1} inputMode="numeric" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <div className="field"><span>Статья</span>
            <CategoryPick value={category} other={other} without={LAB_CATEGORY} onChange={setCategory} onOther={setOther} /></div>
          <label className="field"><span>Комментарий (необязательно)</span>
            <input maxLength={200} placeholder="Например: доставка из Алматы" value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <ExpenseOwner me={me} value={owner} onChange={setOwner} />
          {add.error && <p className="error" role="alert">{Object.values(add.error.fieldErrors)[0] ?? add.error.message}</p>}
          <div className="form-pair">
            <button type="button" className="btn" onClick={() => setOpen(false)}>Отмена</button>
            <button type="submit" className="btn primary" disabled={add.isPending || !category}>Добавить расход</button>
          </div>
        </form>
      ) : (
        <button type="button" className="link tech-more" onClick={() => setOpen(true)}>Другой расход по пациенту</button>
      )}
    </div>
  )
}

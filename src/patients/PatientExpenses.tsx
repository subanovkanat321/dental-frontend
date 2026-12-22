import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ExpenseEdit } from '../lib/ExpenseEdit'
import { CategoryPick, ExpenseOwner } from '../cash/ExpenseForm'
import { ownerDoctorId, useExpenseOwner } from '../cash/expenses'
import { shortDate, somText, todayIn } from '../lib/time'
import { Fold } from '../layout/Fold'
import { EditButton } from '../layout/EditButton'

type Me = Schemas['BookingViewsMe']
type Patient = Schemas['PatientView']

const LAB = 'Зуботехническая лаборатория'

function usePatientExpenses(patientId: number) {
  return useQuery({
    queryKey: ['expenses', 'patient', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/expenses', { params: { path: { patientId } } })),
    retry: false,
  })
}

/**
 * Расход в карточке приёма — строкой-раскрывашкой секции «Приём», как «Материалы»: «Расход (техник, лаборатория) ·
 * 4 500 сом ›». Врачу нужен часто (коронка, техник), поэтому не под «Ещё». Тот же запрос, что внутри, — один на двоих.
 */
export function PatientExpensesFold(props: { patient: Patient; me: Me; doctorId?: number }) {
  const list = usePatientExpenses(props.patient.id)
  const total = (list.data ?? []).reduce((sum, x) => sum + x.amountSom, 0)
  return (
    <Fold title="Расход (техник, лаборатория)" label="Расход по пациенту (техник, лаборатория)" meta={list.data ? (total ? somText(total) : 'нет') : undefined}>
      <PatientExpenses {...props} />
    </Fold>
  )
}

/**
 * Расходы по пациенту (техник, лаборатория): итог и список; «＋ Расход по пациенту» — сумма,
 * статья из того же списка, что в «Расходах» (по умолчанию лаборатория; «Другое» — своя), комментарий. Расход попадает в «Кассу → Расходы». Есть в карточке
 * пациента и в карточке приёма. «Чей расход» видно в форме ({@link ExpenseOwner}): руководитель выбирает
 * (по умолчанию врач приёма), врач — на себя; права проверяет сервер.
 */
export function PatientExpenses({ patient, me, doctorId }: {
  patient: Patient
  me: Me
  /** Врач приёма: из карточки приёма расход записывается на него (админ); иначе — на себя. */
  doctorId?: number
}) {
  const client = useQueryClient()
  const list = usePatientExpenses(patient.id)
  const [open, setOpen] = useState(false)
  // Ошиблись — «изменить» у строки: сумма, статья, дата, комментарий или удалить
  const [editing, setEditing] = useState<number | null>(null)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState(LAB)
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
      void client.invalidateQueries({ queryKey: ['expenses'] })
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
  const items = list.data ?? []
  const total = items.reduce((sum, x) => sum + x.amountSom, 0)
  return (
    <div className="patient-expenses">
      {items.length > 0 && (
        <>
          <p className="hint">💸 Расходы по пациенту: <b className="num">{somText(total)}</b></p>
          <ul className="patient-expense-list" aria-label="Расходы по пациенту">
            {items.map((x) => (
              <li key={x.id}>
                {editing === x.id ? <ExpenseEdit expense={x} onDone={() => setEditing(null)} /> : (
                  <>
                    <span>{x.category} · <b className="num">{somText(x.amountSom)}</b>
                      <span className="hint"> · {x.spentOn ? shortDate(`${x.spentOn}T12:00:00Z`) : ''}{x.comment ? ` · ${x.comment}` : ''}</span></span>
                    <EditButton label={`Изменить расход: ${x.category}`} onClick={() => setEditing(x.id)} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {open ? (
        <form className="form sub-form" aria-label="Расход по пациенту" onSubmit={submit}>
          <label className="field"><span>Сумма, сом</span>
            <input type="number" min={1} inputMode="numeric" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <div className="field"><span>Статья</span>
            <CategoryPick value={category} other={other} onChange={setCategory} onOther={setOther} /></div>
            {category === LAB && <p className="hint small">Работу техника лучше оформить заказом в лабораторию («⋯ → В лабораторию»): расход запишется сам при оплате. Не вносите его в обоих местах — он посчитается дважды.</p>}
          <label className="field"><span>Комментарий (необязательно)</span>
            <input maxLength={200} placeholder="Например: коронка, 2 зуба" value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <ExpenseOwner me={me} value={owner} onChange={setOwner} />
          {add.error && <p className="error" role="alert">{Object.values(add.error.fieldErrors)[0] ?? add.error.message}</p>}
          <div className="actions">
            <button type="submit" className="btn primary" disabled={add.isPending}>Добавить расход</button>
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Отмена</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn" onClick={() => setOpen(true)}>💸 Расход по пациенту (техник)</button>
      )}
    </div>
  )
}

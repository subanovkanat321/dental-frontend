import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { ask } from '../lib/confirm'
import { DateInput } from '../layout/DateInput'
import { somText, todayIn } from '../lib/time'
import { addMonths, dayText, splitPlan, type Row } from './installments'

type Schedule = Schemas['PlanInstallmentsSchedule']
type Installment = Schemas['PlanInstallmentsInstallment']

const STATUS: Record<Installment['status'], string> = {
  PAID: '✅ оплачено',
  PARTLY: 'частично',
  DUE: 'ждём',
  OVERDUE: '⏱ просрочен',
}

/**
 * «💳 График платежей» в плане лечения (V349 бэкенда, All-on-4): дорогой план — частями, даты и суммы; в сумме — ровно
 * сумма плана (проверяет сервер). «Оплачено» считает сервер по кассе пациента (оплаты приёмов и авансы с дня, когда завели
 * график) по порядку дат; деньги приняли мимо кассы — «Отметить оплаченным» руками. Пациент видит график в своём плане
 * (ссылка и Mini App). Ассистенту не показываем — он денег не видит (readOnly).
 */
export function PlanInstallments({ patientId, planSom, addable = true }: {
  patientId: number; planSom: number
  /** Графика нет — предложить «💳 График платежей»; false — его заводят в «Смете» */
  addable?: boolean
}) {
  const client = useQueryClient()
  const key = ['plan-installments', patientId]
  const schedule = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/plan/installments', { params: { path: { patientId } } })),
    retry: false,
  })
  const [editing, setEditing] = useState(false)
  const mark = useMutation<Schedule, ApiError, { id: number; paid: boolean }>({
    mutationFn: ({ id, paid }) => unwrap(api.PUT('/api/patients/{patientId}/plan/installments/{installmentId}/paid', {
      params: { path: { patientId, installmentId: id } }, body: { paid },
    })),
    onSuccess: (fresh) => client.setQueryData(key, fresh),
  })
  const data = schedule.data
  if (!data) return null
  const list = data.installments
  if (editing) {
    return <ScheduleForm patientId={patientId} schedule={data} planSom={planSom} onDone={() => setEditing(false)} />
  }
  if (list.length === 0) {
    return addable && planSom > 0 ? (
      <div className="plan-installments-add">
        <button type="button" className="btn" onClick={() => setEditing(true)}>💳 График платежей</button>
        <span className="hint small">рассрочка: даты и суммы — пациент увидит их в плане</span>
      </div>
    ) : null
  }
  const paid = list.reduce((sum, i) => sum + i.paidSom, 0)
  return (
    <section className="plan-installments" aria-label="График платежей">
      <h3>💳 График платежей <span className="hint small">· оплачено {somText(paid)} из {somText(data.totalSom)}</span></h3>
      {data.totalSom !== data.planSom && (
        <p className="plan-installments-warn" role="status">
          План сейчас — {somText(data.planSom)}, а график — {somText(data.totalSom)}: поправьте график.
        </p>
      )}
      <ol className="plan-installments-list">
        {list.map((i) => (
          <li key={i.id} className={`inst-${i.status.toLowerCase()}`}>
            <span className="num nowrap">{dayText(i.dueOn)}</span>
            <b className="num nowrap">{somText(i.amountSom)}</b>
            <span className="plan-installments-status">
              {STATUS[i.status]}{i.status === 'PARTLY' ? ` ${somText(i.paidSom)}` : ''}{i.manual ? <span className="hint small"> · отмечено руками</span> : null}
            </span>
            {(i.manual || i.status !== 'PAID') && (
              <button type="button" className="btn ghost small" disabled={mark.isPending}
                onClick={() => mark.mutate({ id: i.id, paid: !i.manual })}>
                {i.manual ? 'Снять отметку' : 'Отметить оплаченным'}
              </button>
            )}
          </li>
        ))}
      </ol>
      <p className="hint small">«Оплачено» — по кассе: оплаты приёмов и авансы пациента с {dayText(data.countedFrom ?? todayIn())}, по порядку дат.
        Приняли деньги мимо кассы — «Отметить оплаченным».</p>
      {mark.error && <p className="error small" role="alert">{mark.error.message}</p>}
      <button type="button" className="btn small" onClick={() => setEditing(true)}>Изменить график</button>
    </section>
  )
}

/** Новый график или правка: быстро «разделить на N платежей раз в месяц», затем поправить даты и суммы. */
function ScheduleForm({ patientId, schedule, planSom, onDone }: {
  patientId: number; schedule: Schedule; planSom: number; onDone: () => void
}) {
  const client = useQueryClient()
  const today = todayIn()
  const [count, setCount] = useState(String(schedule.installments.length || 3))
  const [rows, setRows] = useState<Row[]>(() => (schedule.installments.length
    ? schedule.installments.map((i) => ({ dueOn: i.dueOn, amount: String(i.amountSom) }))
    : splitPlan(planSom, 3, today)))
  const sum = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const save = useMutation<Schedule, ApiError, Row[]>({
    mutationFn: (list) => unwrap(api.PUT('/api/patients/{patientId}/plan/installments', {
      params: { path: { patientId } }, body: { installments: list.map((r) => ({ dueOn: r.dueOn, amountSom: Number(r.amount) })) },
    })),
    onSuccess: (fresh) => {
      client.setQueryData(['plan-installments', patientId], fresh)
      onDone()
    },
  })
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <form className="plan-installments form sub-form" aria-label="График платежей"
      onSubmit={(e) => { e.preventDefault(); save.mutate(rows) }}>
      <h3>💳 График платежей <span className="hint small">· сумма плана {somText(planSom)}</span></h3>
      <div className="row plan-installments-split">
        <label className="field"><span>Платежей</span>
          <input aria-label="Сколько платежей" inputMode="numeric" value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        </label>
        <button type="button" className="btn small" disabled={!Number(count)}
          onClick={() => setRows(splitPlan(planSom, Number(count), rows[0]?.dueOn ?? today))}>Разделить поровну, раз в месяц</button>
      </div>
      <ol className="plan-installments-rows">
        {rows.map((r, i) => (
          <li key={i}>
            <DateInput aria-label={`Платёж ${i + 1}: дата`} value={r.dueOn} min={today} onChange={(e) => set(i, { dueOn: e.target.value })} />
            <input aria-label={`Платёж ${i + 1}: сумма`} inputMode="numeric" value={r.amount}
              onChange={(e) => set(i, { amount: e.target.value.replace(/\D/g, '').slice(0, 9) })} />
            <button type="button" className="btn ghost small" aria-label={`Убрать платёж ${i + 1}`} disabled={rows.length <= 1}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button>
          </li>
        ))}
      </ol>
      <button type="button" className="btn small" disabled={rows.length >= 36}
        onClick={() => setRows([...rows, { dueOn: addMonths(rows.at(-1)?.dueOn ?? today, 1), amount: String(Math.max(planSom - sum, 0)) }])}>
        ＋ Платёж</button>
      <p className={sum === planSom ? 'hint small' : 'error small'} role="status">
        Итого {somText(sum)} из {somText(planSom)}{sum === planSom ? ' — сходится' : sum < planSom ? ` — не хватает ${somText(planSom - sum)}` : ` — лишние ${somText(sum - planSom)}`}
      </p>
      {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" disabled={save.isPending || sum !== planSom}>Сохранить график</button>
        <button type="button" className="btn ghost" onClick={onDone}>Отмена</button>
        {schedule.installments.length > 0 && (
          <button type="button" className="btn ghost danger" disabled={save.isPending}
            onClick={() => void ask('Убрать график платежей?').then((ok) => ok && save.mutate([]))}>Убрать график</button>
        )}
      </div>
    </form>
  )
}

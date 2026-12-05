import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { somText, todayIn } from '../lib/time'
import { monthName, todayOf, useEarnings, useMySalary, type Earnings } from './earnings'
import { DoctorExpenses } from '../cash/DoctorExpenses'
import { GoalBar } from './EarningsWidgets'
import { NetMonthBlock } from './NetMonthBlock'
import { MoneyTermsHint } from '../help/MoneyTermsHint'
import { Loading } from '../layout/Loading'

type Me = Schemas['BookingViewsMe']

const percentText = (p?: number) => `${String(Number(p ?? 0)).replace('.', ',')}%`

/** «+12%» / «−5%» / «как и было». */
function changeText(c: number): string {
  if (c === 0) return 'столько же'
  return `${c > 0 ? '+' : '−'}${Math.abs(c)}%`
}

/** «1 рабочий день», «3 рабочих дня», «9 рабочих дней». */
function workDays(n: number): string {
  const mod10 = n % 10
  const mod100 = n % 100
  const word = mod100 >= 11 && mod100 <= 14 ? 'рабочих дней' : mod10 === 1 ? 'рабочий день' : mod10 >= 2 && mod10 <= 4 ? 'рабочих дня' : 'рабочих дней'
  return `${n} ${word}`
}

/**
 * «Касса → Мой заработок» — только своё: сегодня, за месяц (как «к выплате» в «Зарплате»), сравнение
 * с прошлым месяцем на ту же дату и личная цель на месяц. Аренда кресла (частный врач) — только в
 * месячной сумме, «на руки после аренды»; «сегодня» её не делим по дням. Цель и галочку «итог дня» видит и меняет
 * только сам врач. Все суммы считает сервер (GET /api/me/earnings).
 */
export function EarningsTab({ me }: { me: Me }) {
  const q = useEarnings(me)
  if (q.isPending) return <Loading />
  if (q.error) return <p className="error">{q.error.message}</p>
  const independent = Boolean(me.clinic?.independentDoctors)
  const month = todayIn().slice(0, 7)
  return (
    <>
      <EarningsView e={q.data} independent={independent} />
      <RentDue me={me} independent={independent} />
      {me.doctorId != null && (
        <section className="card-block" aria-label="Мои расходы за месяц">
          <h2>Мои расходы за {monthName(month)}</h2>
          <DoctorExpenses me={me} doctorId={me.doctorId} doctorName={me.fullName ?? ''} month={month}
            effect={q.data.rentSom > 0 || independent ? 'Техник, материалы, лаборатория — всё, что вы платите сами: вычитается из «Чистыми за месяц».'
              : 'Расходы на вас: техник, лаборатория. Вычитаются ли они из «К выплате», задаёт руководитель («Техник и расходы врача» в «Зарплате»).'} />
        </section>
      )}
      <NetMonthBlock me={me} />
      <GoalBlock e={q.data} />
    </>
  )
}

const DAY_MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const dayOfMonth = (month: string, day: number) => DAY_MONTH.format(new Date(`${month}-${String(day).padStart(2, '0')}T00:00:00Z`))

/** Прошлый месяц 'YYYY-MM'. */
function previousOf(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

/**
 * «Что платить клинике» — у врача на аренде кресла, когда аренду он отдаёт сам: в клинике «врачи работают независимо»
 * (оплаты пациентов у него) или когда аренда больше заработка («должен клинике»). Этот месяц — сумма и день оплаты,
 * отдал или нет; прошлый — только если там ещё долг. Всё — из своей строки «Зарплаты» (считает сервер).
 */
function RentDue({ me, independent }: { me: Me; independent: boolean }) {
  const month = todayIn().slice(0, 7)
  const previous = previousOf(month)
  const now = useMySalary(me, month)
  const before = useMySalary(me, previous)
  const rentOf = (r: typeof now) => !!r && (!!r.rentFixedSom || Number(r.rentPercent ?? 0) > 0)
  const shown = (r: typeof now) => rentOf(r) && (independent || (r?.owesSom ?? 0) > 0)
  const beforeLeft = before ? Math.max(0, before.owesSom - before.rentReceivedSom) : 0
  if (!shown(now) && !(shown(before) && beforeLeft > 0)) return null
  const line = (r: NonNullable<typeof now>, m: string) => {
    const left = Math.max(0, r.owesSom - r.rentReceivedSom)
    const when = r.rentWaiting && r.rentDay ? `до ${dayOfMonth(m, r.rentDay)}` : r.rentDay ? `с ${dayOfMonth(m, r.rentDay)}` : 'за месяц'
    const amount = r.rentWaiting ? r.rentFixedSom ?? 0 : r.owesSom
    const status = r.rentWaiting ? 'срок ещё не наступил' : left === 0 && r.owesSom > 0 ? '✅ клиника получила' : r.rentReceivedSom > 0 ? `отдали ${somText(r.rentReceivedSom)}, осталось ${somText(left)}` : left > 0 ? 'ещё не отмечено' : ''
    return (
      <div key={m}>
        <dt>{m === month ? `За ${monthName(m)}` : `За ${monthName(m)} (прошлый месяц)`} <span className="hint small">· {when}</span></dt>
        <dd><b className={`num${left > 0 && !r.rentWaiting ? ' tone-bad' : ''}`}>{somText(amount)}</b>{status && <span className="hint small"> · {status}</span>}</dd>
      </div>
    )
  }
  return (
    <section className="card-block" aria-label="Что платить клинике">
      <h2>Что платить клинике</h2>
      <dl className="rent-due-lines">
        {before && shown(before) && beforeLeft > 0 && line(before, previous)}
        {now && shown(now) && line(now, month)}
      </dl>
      <p className="hint small">
        {independent ? 'Оплаты пациентов вы получаете сами, клинике отдаёте аренду кресла' : 'Аренда больше заработка за месяц — разницу вы отдаёте клинике'}
        {now?.rentPercent && Number(now.rentPercent) > 0 ? ` (${String(Number(now.rentPercent)).replace('.', ',')}% от выручки — сумма растёт до конца месяца)` : ''}.
        {' '}Отдали — руководитель отмечает «Получено от врача» в «Касса → Зарплата», здесь появится «✅ клиника получила».
      </p>
    </section>
  )
}

function EarningsView({ e, independent }: { e: Earnings; independent: boolean }) {
  const percent = Number(e.percent ?? 0)
  const month = monthName(e.month)
  const rent = e.rentSom
  const monthSom = e.monthSom
  return (
    <>
      <section className="card-block earnings" aria-label="Мой заработок">
        <h2>Мой заработок <MoneyTermsHint /></h2>
        <dl className="salary-sums">
          <div>
            <dt>{percent > 0 || !e.hasTerms ? 'Сегодня' : 'Сегодня принято'}</dt>
            <dd className="num strong" aria-label="Сегодня">{somText(todayOf(e))}</dd>
          </div>
          <div>
            <dt>{rent > 0 ? `За ${month}, на руки после аренды` : `За ${month}`}</dt>
            <dd className={`num strong${monthSom < 0 ? ' tone-bad' : ''}`} aria-label="За месяц">{monthSom < 0 ? `−${somText(-monthSom)}` : somText(monthSom)}</dd>
          </div>
        </dl>
        {!e.hasTerms ? (
          <>
            <p className="hint">Принято от ваших пациентов: сегодня {somText(e.todayRevenueSom)}, за {month} {somText(e.monthRevenueSom)}.</p>
            <p className="hint small">Процент задаёт руководитель в «Касса → Зарплата» — тогда здесь будет ваш заработок.</p>
          </>
        ) : (
          <p className="hint">
            {percent > 0 ? `Сегодня — ${percentText(e.percent)} от принятых ${somText(e.todayRevenueSom)}. ` : 'Оклад — в итоге месяца, по дням его не делим. '}
            За {month} — {[e.baseSom ? `оклад ${somText(e.baseSom)}` : '', percent > 0 ? `${percentText(e.percent)} от ${somText(e.monthRevenueSom)}` : '']
              .filter(Boolean).join(' + ')}{rent > 0 ? ` − аренда кресла ${somText(rent)}` : ''}{e.labSom > 0 ? ` − техник и расходы ${somText(e.labSom)}` : ''}{independent
              ? '. Оплаты пациентов у вас на руках — это ваш заработок до своих расходов; что останется после них — «Чистыми за месяц» ниже.'
              : ', как «К выплате» в «Зарплате».'}
          </p>
        )}
        {rent > 0 && (
          <p className="hint small" aria-label="Аренда">
            Аренда {somText(rent)} за месяц вычтена из суммы за {month}; в «сегодня» её нет — по дням не делим.
            {monthSom < 0 && ` Пока аренда больше заработка: вы должны клинике ${somText(-monthSom)}.`}
          </p>
        )}
        {e.changePercent != null && (
          <p className="compare" aria-label="Сравнение с прошлым месяцем">
            {/* Процент — по выручке (сервер: оклад одинаков и сглаживал бы разницу), а «было» — заработок. С условиями
                зарплаты это разные числа: «+820% · было 39 400 сом» при 280 593 сом сейчас не сходилось — подписываем оба */}
            Как в прошлом месяце к этой дате: {e.hasTerms && 'выручка '}<b className={e.changePercent > 0 ? 'tone-ok' : 'tone-quiet'}>{changeText(e.changePercent)}</b>
            <span className="hint"> · {e.hasTerms ? 'заработок тогда' : 'было'} {somText(e.previousMonthSom)}</span>
          </p>
        )}
      </section>
    </>
  )
}

/** Цель на месяц: прогресс, «осталось», «в день нужно ≈» и форма. */
function GoalBlock({ e }: { e: Earnings }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(e.goalSom ? String(e.goalSom) : '')
  const put = (data: Earnings) => client.setQueryData(['earnings'], data)
  const goal = useMutation<Earnings, ApiError, number | null>({
    mutationFn: (goalSom) => unwrap(api.PUT('/api/me/earnings/goal', { body: { goalSom: goalSom ?? undefined } })),
    onSuccess: (data) => {
      put(data)
      setEditing(false)
      setValue(data.goalSom ? String(data.goalSom) : '')
    },
  })
  const evening = useMutation<Earnings, ApiError, boolean>({
    mutationFn: (eveningSummary) => unwrap(api.PUT('/api/me/earnings/evening', { body: { eveningSummary } })),
    onSuccess: put,
  })
  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    goal.mutate(value ? Number(value) : null)
  }
  const left = e.goalLeftSom ?? 0
  const showForm = editing || !e.goalSom
  return (
    <section className="card-block earnings-goal" aria-label="Цель на месяц">
      <h2>Цель на месяц</h2>
      {e.goalSom ? (
        <>
          <p className="earn-goal-line"><b className="num">{somText(e.monthSom)}</b> <span className="hint">из {somText(e.goalSom)}</span></p>
          <GoalBar e={e} />
          {left > 0 ? (
            <p aria-label="До цели">
              До цели осталось <b className="num">{somText(left)}</b>
              {e.perDayNeededSom != null
                ? <> · в день нужно ≈ <b className="num">{somText(e.perDayNeededSom)}</b> <span className="hint">на {workDays(e.workDaysLeft)}, считая сегодня</span></>
                : <span className="hint"> · рабочих дней в этом месяце больше нет</span>}
            </p>
          ) : <p className="tone-ok" aria-label="До цели">Цель месяца достигнута</p>}
          <p className="hint small">Цель видите только вы.</p>
        </>
      ) : <p className="hint">Поставьте себе цель — покажем, сколько осталось и сколько нужно в день. Её видите только вы.</p>}
      {showForm ? (
        <form className="row" onSubmit={submit}>
          <label className="field"><span>Цель, сом</span>
            <input inputMode="numeric" value={value} placeholder="например, 250000" onChange={(ev) => setValue(ev.target.value.replace(/\D/g, ''))} />
          </label>
          <button type="submit" className="btn primary" disabled={goal.isPending || !value}>Сохранить цель</button>
          {editing && <button type="button" className="btn" onClick={() => setEditing(false)}>Отмена</button>}
        </form>
      ) : (
        <div className="actions">
          <button type="button" className="btn" onClick={() => setEditing(true)}>Изменить цель</button>
          <button type="button" className="btn quiet" onClick={() => goal.mutate(null)} disabled={goal.isPending}>Убрать цель</button>
        </div>
      )}
      {goal.error && <p className="error">{goal.error.fieldErrors.goalSom ?? goal.error.message}</p>}
      <label className="check">
        <input type="checkbox" checked={e.eveningSummary !== false} disabled={evening.isPending}
          onChange={(ev) => evening.mutate(ev.target.checked)} /> Присылать итог дня в вечерней сводке
      </label>
      {evening.error && <p className="error">{evening.error.message}</p>}
    </section>
  )
}

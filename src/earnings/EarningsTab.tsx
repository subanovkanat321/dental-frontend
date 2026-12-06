import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { somText, todayIn } from '../lib/time'
import { monthName, todayOf, useEarnings, useMySalary, type Earnings } from './earnings'
import { DoctorExpenses } from '../cash/DoctorExpenses'
import { afterCostsLine } from '../cash/afterCosts'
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
 *
 * Руководитель видит экран любого врача так, как его видит сам врач (только просмотр) — из «Зарплаты» ссылкой
 * «Как видит врач» (#/cash/salary/12, cash/SalaryTab): отдельной вкладки «Заработок врачей» нет — дублировала «Зарплату».
 */
export function EarningsTab({ me }: { me: Me }) {
  if (me.doctorId == null) return null
  return <DoctorEarnings me={me} doctorId={me.doctorId} />
}

/**
 * «Мой заработок» врача doctorId. Свой — как всегда (цель меняет сам); чужой (руководитель) — тот же экран и те же
 * ответы сервера (?doctorId=), только просмотр: без формы цели и галочки «итог дня».
 */
export function DoctorEarnings({ me, doctorId, onAll }: { me: Me; doctorId: number; onAll?: () => void }) {
  const own = doctorId === me.doctorId
  const q = useEarnings(me, true, doctorId)
  const name = (me.doctors ?? []).find((d) => d.id === doctorId)?.fullName ?? (own ? me.fullName ?? '' : '')
  if (q.isPending) return <Loading />
  if (q.error) return <p className="error">{q.error.message}</p>
  const independent = Boolean(me.clinic?.independentDoctors)
  const month = todayIn().slice(0, 7)
  return (
    <>
      {!own && (
        <p className="earn-as-doctor" role="note" aria-label="Как видит врач">
          <span>Так свой заработок видит <b>{name || 'врач'}</b>. Только просмотр: цель и «итог дня» врач меняет сам.</span>
          {onAll && <button type="button" className="link" onClick={onAll}>‹ Зарплата</button>}
        </p>
      )}
      <EarningsView e={q.data} independent={independent} title={own ? 'Мой заработок' : `Заработок: ${name || 'врач'}`} />
      <RentDue me={me} independent={independent} doctorId={doctorId} />
      <section className="card-block" aria-label={own ? 'Мои расходы за месяц' : 'Расходы врача за месяц'}>
        <h2>{own ? 'Мои расходы' : 'Расходы врача'} за {monthName(month)}</h2>
        <DoctorExpenses me={me} doctorId={doctorId} doctorName={name} month={month}
          effect={q.data.percentAfterCosts && !independent ? 'Расходы на вас и материалы со склада на ваши приёмы вычитаются из выручки до процента («Процент от выручки после расходов»).'
            : q.data.rentSom > 0 || independent ? 'Техник, материалы, лаборатория — всё, что вы платите сами: вычитается из «Чистыми за месяц».'
            : 'Расходы на вас: техник, лаборатория. Вычитаются ли они из «К выплате», задаёт руководитель («Техник и расходы врача» в «Зарплате»).'} />
      </section>
      <NetMonthBlock me={me} doctorId={doctorId} />
      <GoalBlock e={q.data} readOnly={!own} />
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
function RentDue({ me, independent, doctorId }: { me: Me; independent: boolean; doctorId: number }) {
  const month = todayIn().slice(0, 7)
  const previous = previousOf(month)
  const now = useMySalary(me, month, true, doctorId)
  const before = useMySalary(me, previous, true, doctorId)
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

function EarningsView({ e, independent, title }: { e: Earnings; independent: boolean; title: string }) {
  const percent = Number(e.percent ?? 0)
  const month = monthName(e.month)
  const rent = e.rentSom
  const monthSom = e.monthSom
  return (
    <>
      <section className="card-block earnings" aria-label={title}>
        <h2>{title} <MoneyTermsHint /></h2>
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
            {percent > 0 ? `Сегодня — ${percentText(e.percent)} от принятых ${somText(e.todayRevenueSom)}${e.percentAfterCosts ? ' после сегодняшних расходов и материалов' : ''}. ` : 'Оклад — в итоге месяца, по дням его не делим. '}
            За {month} — {[e.baseSom ? `оклад ${somText(e.baseSom)}` : '', percent > 0 ? `${percentText(e.percent)} от ${e.percentAfterCosts ? `выручки после расходов ${somText(e.percentBaseSom)}` : somText(e.monthRevenueSom)}` : '']
              .filter(Boolean).join(' + ')}{rent > 0 ? ` − аренда кресла ${somText(rent)}` : ''}{e.labSom > 0 ? ` − техник и расходы ${somText(e.labSom)}` : ''}{independent
              ? '. Оплаты пациентов у вас на руках — это ваш заработок до своих расходов; что останется после них — «Чистыми за месяц» ниже.'
              : ', как «К выплате» в «Зарплате».'}
          </p>
        )}
        {/* «Процент от выручки после расходов» — та же расшифровка, что видит руководитель в «Зарплате» */}
        {e.hasTerms && e.percentAfterCosts && percent > 0 && (
          <p className="salary-preview" aria-label="Процент после расходов">
            {afterCostsLine({ revenueSom: e.monthRevenueSom, expensesSom: e.expensesSom, materialsSom: e.materialsSom, percentBaseSom: e.percentBaseSom, percent })}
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

/** Цель на месяц: прогресс, «осталось», «в день нужно ≈» и форма. readOnly — руководитель смотрит врача: без формы. */
function GoalBlock({ e, readOnly = false }: { e: Earnings; readOnly?: boolean }) {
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
          {/* С 2026-12-05 цель видит и руководитель («Заработок врачей»); меняет — только врач */}
          <p className="hint small">{readOnly ? 'Цель врач ставит себе сам.' : 'Цель видите вы и руководитель клиники; меняете — только вы.'}</p>
        </>
      ) : <p className="hint">{readOnly ? 'Врач не поставил себе цель на этот месяц.'
        : 'Поставьте себе цель — покажем, сколько осталось и сколько нужно в день. Её видите вы и руководитель клиники.'}</p>}
      {readOnly ? null : showForm ? (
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
      {!readOnly && (
        <label className="check">
          <input type="checkbox" checked={e.eveningSummary !== false} disabled={evening.isPending}
            onChange={(ev) => evening.mutate(ev.target.checked)} /> Присылать итог дня в вечерней сводке
        </label>
      )}
      {evening.error && <p className="error">{evening.error.message}</p>}
    </section>
  )
}

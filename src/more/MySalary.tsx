import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { daysText } from '../cash/daysText'
import { Timesheet } from '../cash/Timesheet'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { MonthPicker } from '../layout/MonthPicker'
import { shortDate, somText, todayIn } from '../lib/time'
import './mySalary.css'

type Own = Schemas['SalaryCalculatorOwnSalary']

const percentText = (p: Own['percent']) => `${String(Number(p)).replace('.', ',')}%`

/**
 * «Моя зарплата» (#/me/salary, блок «Я») — регистратуре и ассистенту: сколько начислено за месяц, из чего, что уже
 * выплатили и сколько осталось; оклад по табелю — со своим табелем. Только своё: чужие строки и выручку клиники сервер не
 * отдаёт. Условия задаёт и выплаты отмечает руководитель в «Касса → Зарплата».
 */
export function MySalaryPage() {
  const thisMonth = todayIn().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [sheetOpen, setSheetOpen] = useState(false)
  const own = useQuery({
    queryKey: ['salaries', 'mine', month],
    queryFn: () => unwrap(api.GET('/api/salaries/mine', { params: { query: { month } } })),
  })
  const s = own.data
  return (
    <section className="card-block my-salary" aria-label="Моя зарплата">
      <MonthPicker label="Месяц зарплаты" value={month} max={thisMonth} onChange={setMonth} />
      {own.isPending ? <Loading /> : own.error ? <p className="error" role="alert">{own.error.message}</p> : s && (
        s.noTerms && s.paidSom === 0 ? (
          <EmptyState title="Условия пока не заданы">Оклад и процент задаёт руководитель: «Касса → Зарплата». После этого здесь будет видно, сколько начислено.</EmptyState>
        ) : (
          <>
            <dl className="my-salary-sums">
              <div className="main"><dt>{month === thisMonth ? 'Начислено на сегодня' : 'Начислено'}</dt><dd className="num">{somText(s.earnedSom)}</dd></div>
              <div><dt>Выплачено</dt><dd className="num">{somText(s.paidSom)}</dd></div>
              <div><dt>Осталось</dt><dd className="num">{s.leftSom === 0 && s.earnedSom > 0 ? <span className="badge-ok">✓ Выплачено всё</span> : somText(s.leftSom)}</dd></div>
            </dl>

            <h3>Из чего сложилось</h3>
            <ul className="my-salary-list" aria-label="Из чего сложилось">
              {s.baseSom > 0 && (
                <li><span>Оклад{s.byTimesheet && <span className="hint"> · отработано {s.workedDays} из {s.normDays} {daysText(s.normDays ?? 0)}, оклад {somText(s.baseSom)}</span>}</span>
                  <b className="num">{somText(s.baseAccruedSom)}</b></li>
              )}
              {s.percentOf && (
                <li><span>Процент<span className="hint"> · {percentText(s.percent)} от {s.percentOf}</span></span><b className="num">{somText(s.percentSom)}</b></li>
              )}
              {s.noTerms && <li><span className="hint">Условия за этот месяц не заданы</span></li>}
            </ul>

            <h3>Выплаты</h3>
            {s.payments.length ? (
              <ul className="my-salary-list" aria-label="Выплаты">
                {s.payments.map((p, i) => <li key={`${p.paidOn}-${i}`}><span>{shortDate(`${p.paidOn}T12:00:00Z`)}</span><b className="num">{somText(p.amountSom)}</b></li>)}
              </ul>
            ) : <p className="hint small">За этот месяц ещё не выплачивали.</p>}

            {s.byTimesheet && (
              <>
                <button type="button" className="link" aria-expanded={sheetOpen} onClick={() => setSheetOpen(!sheetOpen)}>{sheetOpen ? 'Скрыть табель' : 'Мой табель по дням'}</button>
                {sheetOpen && <Timesheet whose={{ telegramId: s.telegramId }} month={month} name="мой" canEdit={false} showSum={false} />}
              </>
            )}
            <p className="hint small">Не сходится? Условия задаёт и выплаты отмечает руководитель — покажите ему этот экран.</p>
          </>
        )
      )}
    </section>
  )
}

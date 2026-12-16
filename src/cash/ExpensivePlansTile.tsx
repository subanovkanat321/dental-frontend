import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
import { PLAN_STATUS_TEXT } from '../patients/groupsModel'
import { shortDate, somText } from '../lib/time'
import './expensivePlans.css'

/** Пороги «дорогого плана»: 150 000 — по умолчанию (All-on-4, несколько имплантов). */
const THRESHOLDS = [100_000, 150_000, 300_000]

/** Сколько строк показываем сразу. */
const SHOWN = 10

const daysText = (n: number) => {
  const d = n % 10
  const dd = n % 100
  return `${n} ${d === 1 && dd !== 11 ? 'день' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'дня' : 'дней'}`
}

const plansWord = (n: number) => {
  const d = n % 10
  const dd = n % 100
  return d === 1 && dd !== 11 ? 'план' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'плана' : 'планов'
}

/**
 * «Дорогие планы» в «Аналитике» (бэклог 2026-12-07 All-on-4, п. 5) рядом с «Бросили лечение»: незавершённые планы от порога —
 * статус, последний приём, звали ли и сколько дней тишины; «молчит» — живой план без записи и контакта больше 30 дней:
 * пора позвонить. Чьих пациентов показывать, решает сервер (врач — своих, руководитель и регистратура — всех; ассистенту —
 * нет). Нет планов от 150 000 — плитки нет (пока порог не выбрали руками).
 */
export function ExpensivePlansTile() {
  const [minSom, setMinSom] = useState(150_000)
  const [all, setAll] = useState(false)
  // Порог выбирали руками — плитку не прячем, даже если от него планов нет
  const [touched, setTouched] = useState(false)
  const data = useQuery({
    queryKey: ['plans', 'expensive', minSom],
    queryFn: () => unwrap(api.GET('/api/plans/expensive', { params: { query: { minSom, limit: 100 } } })),
    retry: false,
  })
  const r = data.data
  if (!r || (r.total === 0 && !touched)) return null
  const plans = r.plans ?? []
  const rows = all ? plans : plans.slice(0, SHOWN)
  return (
    <section className="card-block chart" aria-label="Дорогие планы">
      <h2>Дорогие планы</h2>
      <div className="segments" role="group" aria-label="Порог суммы плана">
        {THRESHOLDS.map((t) => (
          <button key={t} type="button" aria-pressed={minSom === t} onClick={() => { setMinSom(t); setAll(false); setTouched(true) }}>от {somText(t)}</button>
        ))}
      </div>
      <p className="chart-headline"><b className="num">{r.total}</b> {plansWord(r.total)}
        {r.totalSom > 0 && <span className="hint"> · на <span className="num">{somText(r.totalSom)}</span></span>}
        {r.quiet > 0 && <span className="ep-quiet">молчат {r.quiet}</span>}</p>
      {r.total === 0 ? <p className="hint small">Планов от {somText(minSom)} нет — выберите порог ниже.</p> : (
        <ul className="plain-list expensive-plans" aria-label="Пациенты с дорогим планом">
          {rows.map((p) => (
            <li key={p.patientId}>
              <span>{p.fullName}{p.quiet && <span className="ep-quiet" title={`Больше ${r.quietDays} дней без приёма и звонка`}>молчит {daysText(p.silentDays)}</span>}</span>
              <span className="ep-sum num">{somText(p.totalSom)}</span>
              <span className="ep-meta">
                {p.status ? PLAN_STATUS_TEXT[p.status] : 'План'}
                {p.leftSom < p.totalSom && ` · осталось ${somText(p.leftSom)}`}
                {p.lastVisit ? ` · визит ${shortDate(p.lastVisit)}` : ' · визитов не было'}
                {p.invitedAt && ` · звали ${shortDate(p.invitedAt)}`}
                {p.booked ? ' · записан' : !p.quiet && p.status !== 'REFUSED' && p.silentDays > 0 && ` · тишина ${daysText(p.silentDays)}`}
                {p.doctor && ` · ${p.doctor}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {plans.length > SHOWN && (
        <button type="button" className="btn ghost small" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все ${plans.length}`}</button>
      )}
      <p className="hint small">
        {r.quiet > 0 ? `«Молчит» — не записан и больше ${r.quietDays} дней без приёма, приглашения и правки плана: пора позвонить. ` : ''}
        Позвонить или написать — <a href="#/patients/comeback">«Позвать снова»</a>. По понедельникам число молчащих приходит руководителю в утренней сводке.
      </p>
    </section>
  )
}

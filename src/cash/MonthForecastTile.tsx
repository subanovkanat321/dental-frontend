import { AnimatedSom } from './AnimatedSom'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { api, unwrap } from '../api/client'
import { changeOf } from '../lib/compare'
import { somText } from '../lib/time'
import { MonthGoal } from './MonthGoal'
import './monthForecast.css'

const MONTH = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long' })
const monthName = (m: string) => MONTH.format(new Date(`${m}-01T00:00:00Z`))

/** 'YYYY-MM' прошлого месяца. */
function previous(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

const daysWord = (n: number) => {
  const d = n % 10
  const dd = n % 100
  return d === 1 && dd !== 11 ? 'день' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'дня' : 'дней'
}

/**
 * Плитки руководителя (разбор конкурентов, волна 2): выручка этого месяца, прогноз на конец месяца и прошлый месяц. Прогноз
 * простой и проверяемый — формула под плитками: уже получено + записанные приёмы по их сумме + средняя выручка дня в
 * рабочие дни, где записано меньше средней. Считает сервер (выручка — та же, что в «Аналитике», за вычетом возвратов);
 * видит руководитель, который видит всех врачей (иначе 403 — плиток нет).
 */
export function MonthForecastTile() {
  const data = useQuery({
    queryKey: ['appointments', 'month-forecast'],
    queryFn: () => unwrap(api.GET('/api/appointments/month-forecast')),
    retry: false,
  })
  const f = data.data
  if (!f) return null
  const day = Number(f.today.slice(8, 10))
  const prev = monthName(previous(f.month))
  const toDate = changeOf(f.soFarSom, f.lastMonthToDateSom)
  const vsLast = changeOf(f.forecastSom, f.lastMonthSom)
  return (
    <section className="card-block month-forecast" aria-label="Выручка месяца и прогноз">
      <h2>Выручка за {monthName(f.month)}</h2>
      <ul className="survey-tiles tile-grid three" aria-label="Выручка месяца: числа">
        <Tile title="Уже получено" value={<AnimatedSom som={f.soFarSom} />}
          note={<><span className={`tone-${toDate.tone}`}>{toDate.text}</span> · {prev} по {day}-е: {somText(f.lastMonthToDateSom)}</>} />
        <Tile title="Прогноз на конец месяца" value={<AnimatedSom som={f.forecastSom} />} hero
          note={<><span className={`tone-${vsLast.tone}`}>{vsLast.text}</span> к прошлому месяцу</>} />
        <Tile title={`Прошлый месяц (${prev})`} value={somText(f.lastMonthSom)} note="весь месяц" />
      </ul>
      <MonthGoal f={f} />
      {/* Прогноз ниже прошлого месяца — сразу куда нажать, чтобы заполнить пустые дни, а не только цифра */}
      {f.forecastSom < f.lastMonthSom && f.fillDays > 0 && (
        <p className="small forecast-act">Впереди дней с пустыми окнами: {f.fillDays}. <a href="#/patients/comeback">Позвать пациентов снова ›</a></p>
      )}
      <details className="forecast-how">
        <summary>Как считали прогноз</summary>
        <p className="hint small" aria-label="Формула прогноза">
          {somText(f.soFarSom)} уже получено
          {' + '}{somText(f.bookedSom)} записано вперёд ({f.bookedVisits} {f.bookedVisits === 1 ? 'приём' : f.bookedVisits >= 2 && f.bookedVisits <= 4 ? 'приёма' : 'приёмов'} по сумме услуг)
          {' + '}{somText(f.fillSom)} — средняя выручка дня {somText(f.avgDaySom)} в {f.fillDays} {daysWord(f.fillDays)}, где записано меньше
          {' = '}<b>{somText(f.forecastSom)}</b>.
        </p>
        <p className="hint small">Средняя выручка дня и средний чек ({somText(f.avgCheckSom)}) — за {f.sampleDays} дней до сегодня, по дням с оплатами.
          Приём без услуг с ценой считаем по среднему чеку. Рабочих дней до конца месяца — {f.workDaysLeft} (часы «О клинике» без общих выходных).
          Возвраты пациентам уменьшают выручку.</p>
      </details>
    </section>
  )
}

function Tile({ title, value, note, hero }: { title: string; value: ReactNode; note?: ReactNode; hero?: boolean }) {
  return (
    <li className={hero ? 'survey-tile hero' : 'survey-tile'}>
      <span className="hint">{title}</span>
      <b className="num">{value}</b>
      {note && <span className="hint small">{note}</span>}
    </li>
  )
}

import { AnimatedSom } from './AnimatedSom'
import { useQuery } from '@tanstack/react-query'

import { api, unwrap } from '../api/client'
import { somText } from '../lib/time'
import './cashForecast.css'

const DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const day = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`))

/**
 * «Прогноз кассы на 8 недель» (руководитель, разбор теста «Компас»): по неделям пн–вс — получено (текущая неделя), записано
 * вперёд и досчитанное средней выручкой дня. Долги по сроку оплаты — отдельной строкой, в прогноз не входят: заплатят ли
 * они в срок, неизвестно. Считает сервер; видит руководитель, который видит всех врачей (иначе 403 — плитки нет).
 */
export function CashForecastTile() {
  const data = useQuery({
    queryKey: ['appointments', 'cash-forecast'],
    queryFn: () => unwrap(api.GET('/api/appointments/cash-forecast')),
    retry: false,
  })
  const f = data.data
  if (!f) return null
  const max = Math.max(1, ...f.weeks.map((w) => Math.max(w.forecastSom, w.debtsDueSom)))
  return (
    <section className="card-block cash-forecast" aria-label="Прогноз кассы на 8 недель">
      <h2>Прогноз кассы на 8 недель</h2>
      <p className="cash-forecast-total">Всего за 8 недель <b className="num"><AnimatedSom som={f.totalSom} /></b></p>
      <p className="hint small">Недели — с понедельника по воскресенье.</p>
      <p className="cash-forecast-legend hint small" aria-hidden="true">
        <span><i className="booked" />записано и получено</span><span><i className="fill" />досчитано средней выручкой</span>
      </p>
      <ul className="cash-forecast-weeks">
        {f.weeks.map((w) => (
          <li key={w.from} className={w.current ? 'current' : undefined}>
            <span className="cash-forecast-name">{day(w.from)} – {day(w.to)}{w.current && <em className="cash-forecast-now">сейчас</em>}</span>
            <span className="cash-forecast-bar" aria-hidden="true">
              <span className="booked" style={{ width: `${((w.receivedSom + w.bookedSom) / max) * 100}%` }} />
              <span className="fill" style={{ width: `${(w.fillSom / max) * 100}%` }} />
            </span>
            <b className="num">{somText(w.forecastSom)}</b>
            {w.debtsDueSom > 0 && <span className="hint small cash-forecast-debt">+ долги по сроку {somText(w.debtsDueSom)}</span>}
          </li>
        ))}
      </ul>
      {f.debtsNoDateSom > 0 && <p className="hint small">Ещё долги без срока оплаты: {somText(f.debtsNoDateSom)} — в прогноз не входят.</p>}
      <details className="forecast-how">
        <summary>Как считали прогноз</summary>
        <p className="hint small">Неделя = уже получено (только текущая) + записанные приёмы по сумме услуг (без услуг — по среднему чеку {somText(f.avgCheckSom)})
          + средняя выручка дня {somText(f.avgDaySom)} в каждый будущий рабочий день, где записано меньше средней. Средние — за {f.sampleDays} дней до сегодня,
          по дням с оплатами. Расходы клиники в прогноз не входят. Чем дальше неделя, тем больше в ней «средней» и меньше записанного — это ориентир, а не обещание.</p>
      </details>
    </section>
  )
}

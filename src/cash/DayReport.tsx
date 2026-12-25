import { AnimatedSom } from './AnimatedSom'
import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import './dayReport.css'

type Day = Schemas['CashDaysView']

const METHODS: [string, string][] = [['CASH', 'Наличные'], ['TRANSFER', 'Перевод'], ['CARD', 'Карта']]

/**
 * «Отчёт за день» одним экраном, как в программах-конкурентах: четыре колонки — выручка (по способам оплаты, плюс
 * проданные товары), расходы (по статьям), возвраты пациентам и сальдо дня. Берёт готовое: приход и возвраты — из «Кассы
 * дня», расходы всех видов (не только наличными) — из «Расходов»; ничего не считает сам, кроме итога. Только тому, кто
 * видит деньги клиники (руководитель): остальным сервер расходы не отдаёт — колонки просто не показываем.
 */
export function DayReport({ day, d }: { day: string; d: Day }) {
  const expenses = useQuery({
    queryKey: ['day-report-expenses', day],
    queryFn: () => unwrap(api.GET('/api/expenses', { params: { query: { from: day, to: day } } })),
    retry: false,
  })
  const rows = expenses.data ?? []
  const byCategory = new Map<string, number>()
  rows.forEach((e) => { const c = e.category ?? 'Без статьи'; byCategory.set(c, (byCategory.get(c) ?? 0) + e.amountSom) })
  const expensesSom = rows.reduce((sum, e) => sum + e.amountSom, 0)
  const refundsSom = (d.refunds ?? []).reduce((sum, r) => sum + r.amountSom, 0)
  const revenueSom = d.inSom + d.goodsSom
  const balance = revenueSom - expensesSom - refundsSom
  return (
    <section className="day-report-box" aria-label="Отчёт за день">
      <div className="day-report">
      <div className="day-report-col">
        <h3>Выручка</h3>
        <dl>
          {METHODS.filter(([k]) => (d.inByMethod?.[k] ?? 0) > 0).map(([k, title]) => <div key={k}><dt>{title}</dt><dd className="num">{somText(d.inByMethod![k]!)}</dd></div>)}
          {d.goodsSom > 0 && <div><dt>Товары</dt><dd className="num">{somText(d.goodsSom)}</dd></div>}
          <div className="day-total"><dt>Итого</dt><dd className="num"><AnimatedSom som={revenueSom} /></dd></div>
        </dl>
      </div>
      <div className="day-report-col">
        <h3>Расходы</h3>
        <dl>
          {[...byCategory].map(([category, sum]) => <div key={category}><dt>{category}</dt><dd className="num">{somText(sum)}</dd></div>)}
          {byCategory.size === 0 && <div><dt className="hint">за день нет</dt><dd /></div>}
          <div className="day-total"><dt>Итого</dt><dd className="num">{somText(expensesSom)}</dd></div>
        </dl>
      </div>
      <div className="day-report-col">
        <h3>Возвраты</h3>
        <dl>
          {d.refunds?.length === 0 && <div><dt className="hint">за день нет</dt><dd /></div>}
          <div className="day-total"><dt>Итого</dt><dd className="num">{somText(refundsSom)}</dd></div>
        </dl>
      </div>
      <div className="day-report-col saldo">
        <h3>Сальдо дня</h3>
        <dl>
          <div><dt>Доход</dt><dd className="num">{somText(revenueSom)}</dd></div>
          <div><dt>Расход и возвраты</dt><dd className="num">{somText(expensesSom + refundsSom)}</dd></div>
          <div className={`day-total ${balance < 0 ? 'neg' : ''}`}><dt>Итого</dt><dd className="num">{somText(balance)}</dd></div>
        </dl>
      </div>
      </div>
    </section>
  )
}

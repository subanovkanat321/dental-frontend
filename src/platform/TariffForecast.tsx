import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
import { HelpHint } from '../help/HelpHint'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { plural } from '../lib/plural'
import { somText, todayIn } from '../lib/time'
import { mbText } from './serverHealth'
import { forecastRows, type PriceRow } from './forecastRows'

/**
 * «Если включить оплату» — расчёт под формой тарифов: какой тариф был бы у каждой клиники и сколько выходит за месяц.
 * Считает по тому, что сейчас в форме, ещё до «Сохранить»: владелец примеряет цены. Ничего не включает и клиникам не видно.
 */
export function TariffForecast({ tariffs }: { tariffs: PriceRow[] }) {
  const [discount, setDiscount] = useState('0')
  const [all, setAll] = useState(false)
  const clinics = useQuery({ queryKey: ['tariff-forecast'], queryFn: () => unwrap(api.GET('/api/platform/tariffs/forecast')) })
  const month = todayIn().slice(0, 7)
  const ai = useQuery({
    queryKey: ['platform-ai-usage', month],
    queryFn: () => unwrap(api.GET('/api/platform/ai-usage', { params: { query: { month } } })),
  })
  const percent = Math.min(100, Math.max(0, Number(discount) || 0))
  const rows = forecastRows(clinics.data ?? [], tariffs, percent, new Map((ai.data?.clinics ?? []).map((c) => [c.clinicId, c.som])))
  const working = rows.filter((r) => r.visits > 0)
  const total = working.reduce((sum, r) => sum + r.priceSom, 0)
  const idle = rows.length - working.length
  return (
    <section className="card-block wide tariff-forecast" aria-label="Если включить оплату">
      <h2>Если включить оплату<HelpHint title="Если включить оплату">Расчёт по ценам из формы выше, даже если вы их не сохранили.
        Считаем клиники, где за 30 дней был хотя бы один приём: остальные платить вряд ли станут. Оплату это не включает.</HelpHint></h2>
      {clinics.error && <p className="error" role="alert">{clinics.error.message}</p>}
      {clinics.isPending ? <Loading /> : !rows.length ? <EmptyState compact title="Клиник пока нет" /> : (
        <>
          <ul className="survey-tiles tile-grid" aria-label="Итог расчёта">
            <li className="survey-tile"><span className="hint">В месяц</span><b className="num">{somText(total)}</b></li>
            <li className="survey-tile"><span className="hint">За год помесячно</span><b className="num">{somText(total * 12)}</b></li>
            <li className="survey-tile"><span className="hint">Работают</span><b className="num">{working.length} из {rows.length}</b></li>
            <li className="survey-tile"><span className="hint">ИИ в этом месяце</span><b className="num">{ai.data ? somText(ai.data.som) : '—'}</b></li>
          </ul>
          <label className="field tariff-discount"><span>Скидка нынешним клиникам, %</span>
            <input type="number" min={0} max={100} inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
          <div className="table-scroll">
            <table className="table" aria-label="Клиники и их тариф">
              <thead><tr><th>Клиника</th><th className="r">Врачей</th><th>Тариф</th><th className="r">В месяц</th><th className="r">ИИ, месяц</th>
                <th className="r">Снимки</th></tr></thead>
              <tbody>
                {(all ? rows : working).map((r) => (
                  <tr key={r.clinicId}>
                    <td>{r.name}{r.visits === 0 && <span className="hint small"> · приёмов нет</span>}</td>
                    <td className="r num">{r.doctors}</td>
                    <td>{r.tariff}</td>
                    <td className="r num">{somText(r.priceSom)}</td>
                    <td className="r num">{somText(r.aiSom)}</td>
                    <td className="r num">{mbText(Math.round(r.filesBytes / 1024 / 1024))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {idle > 0 && (
            <button type="button" className="btn ghost small" onClick={() => setAll(!all)}>
              {all ? 'Только работающие' : `Показать ещё ${idle} ${plural(idle, 'клинику', 'клиники', 'клиник')} без приёмов`}</button>
          )}
        </>
      )}
    </section>
  )
}

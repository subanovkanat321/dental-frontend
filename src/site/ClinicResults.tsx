import { useEffect, useState } from 'react'

import type { Schemas } from '../api/client'
import { getJson } from './web'

type Results = Schemas['PublicResultsControllerResults']

const n = (x: number) => new Intl.NumberFormat('ru-RU').format(x)

/**
 * «Результаты клиник в Tish» на странице для клиник (/about): обезличенные суммы /web/results за 90 дней. Сервер сам прячет числа,
 * пока клиник и событий меньше порога (k-анонимность), — тогда раздела нет. Ниже — только клиники, которые сами включили
 * «Показывать нашу клинику в результатах Tish» (по умолчанию выключено), и без их выручки.
 */
export function ClinicResults() {
  const [r, setResults] = useState<Results | null>(null)
  useEffect(() => {
    void getJson<Results>('/web/results').then(({ data }) => setResults(data))
  }, [])
  if (!r) return null
  const items: [value: string, text: string][] = []
  if (r.returnedPatients) items.push([n(r.returnedPatients), 'пациентов вернули через «Позвать снова»'])
  if (r.returnedRevenueSom) items.push([`~${n(r.returnedRevenueSom)}`, 'сом принесли вернувшиеся пациенты'])
  if (r.noShowReductionPoints) items.push([`−${r.noShowReductionPoints}`, 'п.п. меньше неявок с напоминанием, чем без'])
  if (r.selfBookedPercent) items.push([`${r.selfBookedPercent}%`, 'записей пациенты сделали сами'])
  if (!items.length) return null
  const shown = r.shown ?? []
  return (
    <section id="results" className="about-slide about-statement" aria-labelledby="about-results">
      <div className="about-inner narrow">
        <h2 id="about-results">Результаты клиник в Tish</h2>
        <ul className="about-results">{items.map(([value, text]) => <li key={text}><strong className="num">{value}</strong><span>{text}</span></li>)}</ul>
        {shown.length > 0 && (
          <div className="about-results-shown">
            <h3>Клиники, которые разрешили показать свои результаты</h3>
            <ul>
              {shown.map((c) => (
                <li key={`${c.name}-${c.city ?? ''}`}>
                  <strong>{c.name}</strong>{c.city && <span>{c.city}</span>}
                  <span className="about-results-facts">
                    {[c.returnedPatients ? `вернули ${n(c.returnedPatients)} пац.` : null,
                      c.selfBookedPercent ? `${c.selfBookedPercent}% записей — сами` : null,
                      c.noShowReductionPoints ? `неявок меньше на ${c.noShowReductionPoints} п.п.` : null].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="about-note">За последние {r.days} дней{r.clinics ? `, клиник: ${r.clinics}` : ''}. Только суммы по всем клиникам, без имён пациентов. «Вернули» — пациент
          пришёл в течение 30 дней после приглашения; неявки сравниваем у записей с напоминанием и без.</p>
      </div>
    </section>
  )
}

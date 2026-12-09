import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { MonthPicker } from '../layout/MonthPicker'
import { sourceLabel } from '../lib/sources'
import { somText, todayIn } from '../lib/time'
import './adSpend.css'

type Report = Schemas['AdSpendReport']
type Row = Schemas['AdSpendRow']

/** «+200 %» / «−25 %»: окупилась реклама или нет. */
function roiText(roi: number): string {
  return roi > 0 ? `+${roi}%` : roi < 0 ? `−${Math.abs(roi)}%` : '0%'
}

/**
 * «Реклама: окупаемость» в «Аналитике» руководителя (разбор конкурентов, волна 2): затраты за месяц на каждый источник «Откуда
 * узнали о клинике» вносят прямо в таблице (Enter или уйти из поля — сохранено; пусто или 0 — убрать), рядом — новые
 * пациенты месяца из этого источника, всё, что они заплатили с первого визита, цена одного пациента и окупаемость. Считает
 * сервер; видит и вносит руководитель (иначе 403 — плитки нет). Свой месяц: затраты — помесячные.
 */
export function AdSpendTile({ initialMonth }: { initialMonth: string }) {
  const max = todayIn().slice(0, 7)
  const [month, setMonth] = useState(initialMonth)
  const client = useQueryClient()
  const key = ['ad-spend', month]
  const data = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/ad-spend', { params: { query: { month } } })),
    retry: false,
  })
  const save = useMutation<Report, ApiError, { sourceId: number; amountSom: number }>({
    mutationFn: (b) => unwrap(api.PUT('/api/ad-spend', { body: { month, ...b } })),
    onSuccess: (r) => client.setQueryData(key, r),
  })
  const r = data.data
  if (!r) return null
  const anySpend = r.total.spendSom > 0
  return (
    <section className="card-block ad-spend" aria-label="Реклама: окупаемость">
      <h2>Реклама: окупаемость</h2>
      <div className="ad-spend-tools">
        <MonthPicker label="Месяц затрат на рекламу" value={month} max={max} onChange={setMonth} />
        {anySpend && (
          <span className="head-note" aria-label="Итог рекламы">
            затраты <b className="num">{somText(r.total.spendSom)}</b> · новых {r.total.newPatients}
            {r.total.roiPercent != null && <> · окупаемость <b className={r.total.roiPercent >= 0 ? 'tone-ok' : 'tone-bad'}>{roiText(r.total.roiPercent)}</b></>}
          </span>
        )}
      </div>
      <div className="table-scroll">
        <table className="table ad-spend-table" aria-label="Окупаемость по источникам">
          <thead>
            <tr><th>Источник</th><th className="num">Новых</th><th className="num">Их оплаты</th><th className="num">Затраты</th>
              <th className="num">За пациента</th><th className="num">Окупаемость</th></tr>
          </thead>
          <tbody>
            {r.sources.map((s) => (
              <tr key={s.sourceId ?? 'none'}>
                <td>{sourceLabel(s)}{s.active === false && <span className="hint"> (скрыт)</span>}</td>
                <td className="num">{s.newPatients}</td>
                <td className="num">{somText(s.revenueSom)}</td>
                <td className="num">
                  {s.sourceId == null ? <span className="hint">—</span>
                    : <SpendInput key={`${month}-${s.sourceId}-${s.spendSom}`} row={s} busy={save.isPending && save.variables?.sourceId === s.sourceId}
                      onSave={(amountSom) => save.mutate({ sourceId: s.sourceId!, amountSom })} />}
                </td>
                <td className="num">{s.costPerPatientSom != null ? somText(s.costPerPatientSom) : '—'}</td>
                <td className="num">{s.roiPercent != null ? <span className={s.roiPercent >= 0 ? 'tone-ok' : 'tone-bad'}>{roiText(s.roiPercent)}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
      {/* Поле сохраняется само, при уходе из него — без отметки руководитель не знает, записалось ли */}
      {save.isSuccess && <p className="tone-ok small" role="status">Затраты сохранены — окупаемость пересчитана</p>}
      <p className="hint small">Новые — первый приём в клинике в этом месяце, источник — «Откуда узнал о клинике» в карточке. «Их оплаты» — всё,
        что они заплатили с первого визита по сегодня (за вычетом возвратов). Окупаемость = (оплаты − затраты) / затраты.</p>
    </section>
  )
}

/** Затраты источника: число в сомах; сохраняется по Enter и при уходе из поля, если поменялось. */
function SpendInput({ row, busy, onSave }: { row: Row; busy: boolean; onSave: (amountSom: number) => void }) {
  const [value, setValue] = useState(row.spendSom ? String(row.spendSom) : '')
  const commit = () => {
    const n = Number(value.replace(/\s/g, '') || '0')
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n) || n === row.spendSom) return
    onSave(n)
  }
  return (
    <input className="ad-spend-input num" inputMode="numeric" placeholder="0" value={value} disabled={busy}
      aria-label={`Затраты: ${sourceLabel(row)}, сом`}
      onChange={(e) => setValue(e.target.value.replace(/[^\d\s]/g, ''))} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
  )
}

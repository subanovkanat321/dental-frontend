import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import './stock.css'

type Supply = Schemas['SupplyView']
type Recounted = Schemas['SupplyServiceRecounted']

/**
 * «Пересчитать склад» списком (2026-12-09): все материалы на экране, «по учёту» и поле «насчитали». Пустая строка —
 * не считали, пропустить. «Сохранить» — разницы уходят на сервер одним запросом и становятся поправками «пересчёт»
 * (в истории материала и в «Расходах на склад» — «Потери и пересчёт»). Пока считали, кто-то списал или принял
 * поставку — сервер ничего не записывает и отвечает 409: обновить список и проверить эти строки.
 */
export function StockRecount({ supplies, onClose }: { supplies: Supply[]; onClose: () => void }) {
  const client = useQueryClient()
  // Что насчитали — по id материала; «по учёту» запоминаем в момент ввода (то, что человек видел на экране)
  const [actual, setActual] = useState<Record<number, string>>({})
  const [done, setDone] = useState<Recounted | null>(null)
  const rows = [...supplies].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'ru'))
  const bad = (v: string | undefined) => v != null && v.trim() !== '' && !/^\d+$/.test(v.trim())
  const entered = rows.filter((s) => (actual[s.id] ?? '').trim() !== '')
  const invalid = Object.values(actual).some(bad)
  const diff = (s: Supply) => {
    const v = (actual[s.id] ?? '').trim()
    return v === '' || bad(v) ? null : Number(v) - s.quantity
  }
  const changed = entered.filter((s) => diff(s) !== 0).length
  const save = useMutation<Recounted, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/supplies/recount', {
      body: { items: entered.map((s) => ({ supplyId: s.id, expected: s.quantity, actual: Number(actual[s.id]) })) },
    })),
    onSuccess: (r) => {
      setDone(r)
      setActual({})
      void client.invalidateQueries({ queryKey: ['supplies'] })
      void client.invalidateQueries({ queryKey: ['supply-history'] })
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (entered.length && !invalid) save.mutate()
  }
  const refresh = () => {
    save.reset()
    void client.invalidateQueries({ queryKey: ['supplies'] })
  }

  return (
    <section className="card-block stock-recount" aria-label="Пересчитать склад">
      <h2>Пересчитать склад</h2>
      <p className="hint">Посчитайте, что лежит на полке, и впишите. Пустые строки не трогаем. Разница с учётом запишется
        поправкой «пересчёт» — её видно в истории материала и в «Расходах на склад».</p>
      {done && (
        <p className="notice tone-ok" role="status">
          Пересчитано: {done.checked}. {done.changed
            ? `Поправлено: ${done.changed}${done.lost ? ` · не нашли ${done.lost}` : ''}${done.found ? ` · нашли лишних ${done.found}` : ''}.`
            : 'Всё сошлось с учётом.'}
        </p>
      )}
      <form onSubmit={submit}>
        <table className="table stock-recount-table" aria-label="Пересчёт материалов">
          <thead><tr><th>Материал</th><th className="r">По учёту</th><th className="stock-recount-in">Насчитали</th><th className="stock-recount-diff">Разница</th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const d = diff(s)
              return (
                <tr key={s.id}>
                  <td>{s.name}{s.doctorName ? <span className="hint small"> · {s.doctorName}</span> : null}</td>
                  <td className="r nowrap" data-label="По учёту">{s.quantity} {s.unit}</td>
                  <td className="stock-recount-in nowrap" data-label="Насчитали">
                    <input type="text" inputMode="numeric" aria-label={`Насчитали: ${s.name}`} placeholder="—"
                      aria-invalid={bad(actual[s.id]) || undefined} value={actual[s.id] ?? ''}
                      onChange={(e) => setActual({ ...actual, [s.id]: e.target.value })} />
                  </td>
                  <td className={`stock-recount-diff nowrap ${d == null || d === 0 ? 'hint' : d < 0 ? 'tone-bad' : 'tone-ok'}`} data-label="Разница">
                    {d == null ? '' : d === 0 ? 'сошлось' : `${d > 0 ? '+' : '−'}${Math.abs(d)} ${s.unit}`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {invalid && <p className="error">Количество — целое число от 0</p>}
        {save.error && (
          <div className="error" role="alert">
            <p>{save.error.fieldErrors.items ?? save.error.message}</p>
            {save.error.status === 409 && <button type="button" className="btn small" onClick={refresh}>Обновить остатки</button>}
          </div>
        )}
        <div className="actions stock-start-actions">
          <button type="submit" className="btn primary" disabled={!entered.length || invalid || save.isPending}>
            {entered.length ? `Сохранить · ${entered.length}${changed ? `, разница у ${changed}` : ''}` : 'Сохранить'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Закрыть</button>
        </div>
      </form>
    </section>
  )
}

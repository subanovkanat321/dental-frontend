import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { canEditServices } from '../lib/roles'
import { Loading } from '../layout/Loading'
import './stock.css'

type Me = Schemas['BookingViewsMe']
type Row = Schemas['SupplyStarterStartRow']

/**
 * «Заполнить склад за минуту» — на пустом складе вместо двух наборов (аудит склада 2026-12-03). Одна таблица ходовых
 * материалов под профиль клиники (детской — без имплантов и отбеливания): минимум уже подставлен, человек вводит
 * только «сколько есть»; пустая строка — пропустить. Сервер заводит материалы, записывает остаток «начальным
 * остатком» (не поставкой — в «Расходах на склад» не будет поставок без суммы) и ставит нормы услугам.
 * Регистратуре и ассистенту — только «＋ Новый материал» (нормы услуг ведут руководитель и врачи).
 */
export function StockStart({ me, onNew }: { me: Me; onNew: () => void }) {
  const client = useQueryClient()
  const allowed = canEditServices(me)
  const rows = useQuery({
    queryKey: ['supplies-start'],
    queryFn: () => unwrap(api.GET('/api/supplies/start')),
    enabled: allowed,
  })
  // Ввод по ключу строки: сколько есть и минимум (пусто — как предложено)
  const [have, setHave] = useState<Record<string, string>>({})
  const [mins, setMins] = useState<Record<string, string>>({})
  const save = useMutation<Schemas['SupplyStarterStarted'], ApiError>({
    mutationFn: () => unwrap(api.POST('/api/supplies/start', {
      body: {
        items: (rows.data ?? []).filter((r) => (have[r.key ?? ''] ?? '').trim() !== '').map((r) => ({
          key: r.key,
          quantity: Number(have[r.key ?? '']),
          minQuantity: (mins[r.key ?? ''] ?? '').trim() === '' ? r.minQuantity : Number(mins[r.key ?? '']),
        })),
      },
    })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['supplies'] })
      void client.invalidateQueries({ queryKey: ['supplies-start'] })
    },
  })
  const bad = (v: string | undefined) => v != null && v.trim() !== '' && !/^\d+$/.test(v.trim())
  const filled = Object.values(have).filter((v) => v.trim() !== '').length
  const invalid = Object.values(have).some(bad) || Object.values(mins).some(bad)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (filled && !invalid) save.mutate()
  }

  return (
    <section className="card-block stock-start" aria-label="Заполнить склад">
      <h2>Заполнить склад за минуту</h2>
      <p className="hint">Впишите, сколько сейчас есть — остальное можно оставить пустым. Минимум уже стоит: дойдёт до
        него — бот напомнит заказать. Материалы сразу встанут в нормы услуг, и на приёме их можно будет списать одной кнопкой.</p>
      {!allowed && <p className="hint small">Заполняют руководитель и врачи. Можно добавить материал вручную.</p>}
      {rows.isPending && allowed && <Loading />}
      {rows.error && <p className="error">{rows.error.message}</p>}
      {rows.data && rows.data.length > 0 && (
        <form onSubmit={submit}>
          <table className="table stock-start-table" aria-label="Материалы для склада">
            <thead><tr><th>Материал</th><th className="r">Сколько есть</th><th className="stock-start-min">Минимум</th></tr></thead>
            <tbody>
              {rows.data.map((r: Row) => {
                const key = r.key ?? ''
                return (
                  <tr key={key}>
                    <td>{r.name}</td>
                    <td className="r nowrap">
                      <input type="text" inputMode="numeric" aria-label={`Сколько есть: ${r.name}`} placeholder="—"
                        aria-invalid={bad(have[key]) || undefined} value={have[key] ?? ''}
                        onChange={(e) => setHave({ ...have, [key]: e.target.value })} /> <span className="hint small">{r.unit}</span>
                    </td>
                    {/* Не .r: на складе у последней .r-ячейки своё место на телефоне (кнопка «−1», ui-v2-forms.css) */}
                    <td className="stock-start-min nowrap">
                      <input type="text" inputMode="numeric" aria-label={`Минимум: ${r.name}`} placeholder={String(r.minQuantity)}
                        aria-invalid={bad(mins[key]) || undefined} value={mins[key] ?? ''}
                        onChange={(e) => setMins({ ...mins, [key]: e.target.value })} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {invalid && <p className="error">Количество — целое число от 0</p>}
          {save.error && <p className="error" role="alert">{Object.values(save.error.fieldErrors)[0] ?? save.error.message}</p>}
          <div className="actions stock-start-actions">
            <button type="submit" className="btn primary" disabled={!filled || invalid || save.isPending}>
              {filled ? `Сохранить · ${filled}` : 'Сохранить'}</button>
            <button type="button" className="btn ghost" onClick={onNew}>＋ Свой материал</button>
          </div>
        </form>
      )}
      {(!allowed || rows.data?.length === 0) && (
        <div className="actions"><button type="button" className="btn primary" onClick={onNew}>＋ Новый материал</button></div>
      )}
      {/* Склад уже ведут в Excel — лист «Склад» в «Загрузить из Excel» (руководитель) */}
      {me.admin && <p className="hint small">Ведёте склад в Excel? <a href="#/settings/data">Загрузить из таблицы</a> — лист «Склад».</p>}
    </section>
  )
}

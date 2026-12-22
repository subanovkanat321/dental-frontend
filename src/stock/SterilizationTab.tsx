import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { shortDate, timeOf } from '../lib/time'
import { SterilizationLabels } from './SterilizationLabels'
import './sterilization.css'

type Cycle = Schemas['SterilizationLogCycle']

/**
 * «Склад → Стерилизация»: журнал циклов автоклава (для проверок). Одна строка — набор, режим, результат. Записывает
 * любой сотрудник (стерилизует ассистент или медсестра); исправлять запись нельзя — ошиблись, удалите и внесите заново
 * (удалять может руководитель). Время цикла — по умолчанию «сейчас», по Бишкеку; телефон — одна колонка карточек.
 */
export function SterilizationTab({ canDelete }: { canDelete: boolean }) {
  const client = useQueryClient()
  const list = useQuery({
    queryKey: ['sterilization'],
    queryFn: () => unwrap(api.GET('/api/sterilization', { params: { query: { days: 90 } } })),
  })
  const [kit, setKit] = useState('')
  const [device, setDevice] = useState('')
  const [temp, setTemp] = useState('')
  const [minutes, setMinutes] = useState('')
  const [passed, setPassed] = useState(true)
  const [note, setNote] = useState('')
  const [labels, setLabels] = useState<Cycle | null>(null)
  const refresh = () => void client.invalidateQueries({ queryKey: ['sterilization'] })
  const add = useMutation<Cycle, ApiError, void>({
    mutationFn: () => unwrap(api.POST('/api/sterilization', {
      body: { kit, device, passed, note, temperatureC: temp ? Number(temp) : undefined, minutes: minutes ? Number(minutes) : undefined },
    })),
    onSuccess: () => {
      setKit('')
      setNote('')
      refresh()
    },
  })
  const remove = useMutation<unknown, ApiError, number>({
    mutationFn: (id) => unwrap(api.DELETE('/api/sterilization/{id}', { params: { path: { id } } })),
    onSuccess: refresh,
  })
  const rows = list.data ?? []
  return (
    <section className="card-block sterilization" aria-label="Журнал стерилизации">
      <h2>Журнал стерилизации</h2>
      <form className="sterilization-form" aria-label="Новый цикл" onSubmit={(e) => {
        e.preventDefault()
        add.mutate()
      }}>
        <label>Что стерилизовали
          <input value={kit} maxLength={200} placeholder="Набор для осмотра, 2 шт." onChange={(e) => setKit(e.target.value)} />
        </label>
        <label>Автоклав
          <input value={device} maxLength={80} placeholder="Автоклав 1" onChange={(e) => setDevice(e.target.value)} />
        </label>
        <label>Температура, °C
          <input inputMode="numeric" value={temp} placeholder="134" onChange={(e) => setTemp(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </label>
        <label>Минут
          <input inputMode="numeric" value={minutes} placeholder="20" onChange={(e) => setMinutes(e.target.value.replace(/\D/g, '').slice(0, 3))} />
        </label>
        <label className="check"><input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} /> Цикл прошёл успешно</label>
        <label>Заметка
          <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="submit" className="btn primary" disabled={!kit.trim() || add.isPending}>Записать цикл</button>
      </form>
      {add.error && <p className="error" role="alert">{add.error.message}</p>}
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
      {list.isPending ? <Loading />
        : list.error ? <p className="error">{list.error.message}</p>
          : !rows.length ? <EmptyState compact title="Записей за 90 дней нет">Запишите первый цикл — журнал нужен для проверок.</EmptyState> : (
            <ul className="sterilization-list" aria-label="Циклы стерилизации">
              {rows.map((c) => (
                <li key={c.id} className={c.passed ? '' : 'failed'}>
                  <span className="when num">{shortDate(c.doneAt, true)} {timeOf(c.doneAt)}</span>
                  <span className="what">{c.kit}</span>
                  <span className="sub hint small">{[c.device, c.temperatureC ? `${c.temperatureC} °C` : null, c.minutes ? `${c.minutes} мин` : null,
                    c.passed ? 'успешно' : 'НЕ прошёл', c.note].filter(Boolean).join(' · ')}</span>
                  <button type="button" className="link" aria-label={`Наклейки: ${c.kit}`} onClick={() => setLabels(c)}>🏷 наклейки</button>
                  {canDelete && <button type="button" className="link" aria-label={`Удалить запись: ${c.kit}`} onClick={() => remove.mutate(c.id)}>удалить</button>}
                </li>
              ))}
            </ul>
          )}
      {labels && <SterilizationLabels cycle={labels} onClose={() => setLabels(null)} />}
    </section>
  )
}

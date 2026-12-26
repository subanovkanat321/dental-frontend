import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, ApiError, type Schemas } from '../api/client'
import { Select } from '../layout/Select'
import { monthOf } from './termsPeriod'
import './salarySections.css'

type Entry = Schemas['SalaryControllerServicePercent']

const pct = (v: number | string | undefined | null) => `${String(Number(v ?? 0)).replace('.', ',')}%`

/**
 * «Особые проценты по услугам» в условиях врача: на конкретную услугу прайса — свой процент вместо раздела и общего
 * («Пломба — 35%»). Строки сохраняются сразу, не кнопкой «Сохранить» формы: у них свои адреса на сервере. Считает сервер.
 *
 * @param month с какого месяца действуют — тот же, что у остальных условий в форме
 */
export function SalaryServicePercents({ doctorId, month, basePercent }: { doctorId: number; month: string; basePercent: string }) {
  const client = useQueryClient()
  const key = ['salary-service-percents', doctorId, month]
  const query = { month }
  const list = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET('/api/salaries/{doctorId}/services', { params: { path: { doctorId }, query } })) })
  const services = useQuery({
    queryKey: ['service-types'],
    queryFn: () => unwrap(api.GET('/api/service-types')),
    staleTime: 5 * 60_000,
    select: (all) => all.filter((s) => s.active !== false),
  })
  const [serviceId, setServiceId] = useState('')
  const [percent, setPercent] = useState('')
  const [problem, setProblem] = useState('')

  const done = (next: Entry[]) => {
    client.setQueryData(key, next)
    // Тот же процент может действовать и в соседнем месяце — его список перечитаем, когда откроют
    void client.invalidateQueries({ queryKey: ['salary-service-percents', doctorId], refetchType: 'none' })
    setProblem('')
    // Особый процент меняет заработок врача: карточки «Зарплаты» пересчитывает сервер
    void client.invalidateQueries({ queryKey: ['salaries'] })
  }
  const fail = (e: ApiError) => setProblem(Object.values(e.fieldErrors)[0] ?? e.message)
  const add = useMutation<Entry[], ApiError, void>({
    mutationFn: () => unwrap(api.PUT('/api/salaries/{doctorId}/services/{serviceTypeId}', {
      params: { path: { doctorId, serviceTypeId: Number(serviceId) }, query }, body: { percent: Number(percent.replace(',', '.')) },
    })),
    onSuccess: (next) => { done(next); setServiceId(''); setPercent('') },
    onError: fail,
  })
  const remove = useMutation<Entry[], ApiError, number>({
    mutationFn: (serviceTypeId) => unwrap(api.DELETE('/api/salaries/{doctorId}/services/{serviceTypeId}', { params: { path: { doctorId, serviceTypeId }, query } })),
    onSuccess: done,
    onError: fail,
  })

  const items = list.data ?? []
  const free = (services.data ?? []).filter((s) => !items.some((i) => i.serviceTypeId === s.id))
  const ready = serviceId !== '' && percent !== '' && !Number.isNaN(Number(percent.replace(',', '.')))

  return (
    <div className="field section-percents service-percents" role="group" aria-label="Особые проценты по услугам">
      <span>Особые проценты по услугам</span>
      {items.map((s) => (
        <div key={s.serviceTypeId} className="section-percents-row">
          <span>{s.name}</span>
          <b className="num">{pct(s.percent)}</b>
          <button type="button" className="btn quiet" aria-label={`Убрать особый процент: ${s.name}`} disabled={remove.isPending}
            onClick={() => remove.mutate(s.serviceTypeId)}>✕</button>
        </div>
      ))}
      {free.length > 0 && (
        <div className="section-percents-row">
          <Select aria-label="Услуга прайса" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">＋ Услуга прайса…</option>
            {free.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
          </Select>
          <input inputMode="decimal" aria-label="Процент на услугу" value={percent} placeholder={basePercent || '0'}
            onChange={(e) => setPercent(e.target.value.replace(/[^\d.,]/g, ''))} />
          <span>%</span>
          <button type="button" className="btn ghost" disabled={!ready || add.isPending} onClick={() => add.mutate()}>Добавить</button>
        </div>
      )}
      {problem && <span className="hint small" role="alert">{problem}</span>}
      <span className="hint small">Услуга с особым процентом считается по нему — вместо процента раздела и общего{basePercent ? ` (${pct(basePercent.replace(',', '.'))})` : ''}. Строки сохраняются сразу, действуют с {monthOf(month)}.</span>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { ServicePicker } from '../clinic/ServicePicker'
import { servicesOfDoctor } from '../lib/doctorServices'
import { isAssistant } from '../lib/roles'
import { serviceEmoji } from '../lib/serviceEmoji'
import { qtyForTeeth } from './teethQty'
import { useAppointmentAction } from './useAppointmentAction'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']
type Service = Schemas['ServiceTypeView']
type Line = Schemas['ServiceLine']

/**
 * «＋ Услуга на выбранные» (2026-12-09, разбор конкурентов): выбрали зубы на формуле приёма — услуга из прайса одной строкой
 * в «Услугах» приёма: зубы — выбранные (по номеру, как чипы), количество — по зубам ({@link qtyForTeeth}). Цену и сумму считает
 * сервер по прайсу — тот же POST …/services, что «＋ Услуга», и те же права. Выбор зубов остаётся: можно добавить ещё
 * услугу на ту же группу. После добавления — «× 1» / «× N»: поправить количество одним нажатием.
 */
export function TeethServiceAdd({ appointment: a, me, teeth, onDone }: { appointment: Appointment; me: Me; teeth: number[]; onDone: () => void }) {
  const action = useAppointmentAction(a)
  const prices = !isAssistant(me)
  const [added, setAdded] = useState<Line | null>(null)
  const services = useQuery({
    queryKey: ['service-types'],
    queryFn: () => unwrap(api.GET('/api/service-types')),
    staleTime: 5 * 60_000,
  })
  const offered = servicesOfDoctor((services.data ?? []).filter((s) => s.active !== false), me.doctorServices, a.doctorId)
  const pick = (id: number | '', service?: Service) => {
    if (id === '') return
    const qty = qtyForTeeth(service ?? offered.find((s) => s.id === id), teeth.length)
    action.mutate({ kind: 'addLine', body: { serviceTypeId: id, teeth, qty } }, {
      // Новая строка — последняя этой услуги с этими зубами (id растут)
      onSuccess: (fresh) => setAdded((fresh.services ?? []).filter((l) => l.serviceTypeId === id && l.teeth.join() === teeth.join())
        .reduce<Line | null>((last, l) => (!last || l.id > last.id ? l : last), null)),
    })
  }
  const setQty = (line: Line, qty: number) => action.mutate({ kind: 'updateLine', lineId: line.id, body: { qty } }, {
    onSuccess: (fresh) => setAdded(fresh.services?.find((l) => l.id === line.id) ?? null),
  })
  const error = action.error ? action.error.fieldErrors.teeth ?? action.error.fieldErrors.qty ?? action.error.fieldErrors.serviceTypeId ?? action.error.message : null
  return (
    <div className="teeth-service">
      <ServicePicker instant aria-label="Услуга на выбранные зубы" services={offered} value="" prices={prices} placeholder="Выберите услугу…"
        onChange={pick} />
      <p className="hint small">Одна строка в «Услугах» приёма: зубы {teeth.join(', ')}, количество — по числу зубов ({teeth.length}), у цены «за посещение», «за челюсть» и «за час» — 1. Цена — по прайсу.</p>
      {added && (
        <p className="teeth-service-done" role="status">
          <span>Добавлено: {serviceEmoji(added.name)} {added.name} · {added.teeth.join(', ')}{added.qty > 1 ? ` × ${added.qty}` : ''}</span>
          {added.qty > 1 && (
            <button type="button" className="link" disabled={action.isPending} onClick={() => setQty(added, 1)}>Сделать × 1</button>
          )}
          {added.qty === 1 && added.teeth.length > 1 && (
            <button type="button" className="link" disabled={action.isPending} onClick={() => setQty(added, added.teeth.length)}>
              По зубам: × {added.teeth.length}</button>
          )}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn ghost small" onClick={onDone}>Готово</button>
    </div>
  )
}

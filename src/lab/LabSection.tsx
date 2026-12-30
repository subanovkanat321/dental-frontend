import { useState } from 'react'

import type { Schemas } from '../api/client'
import { usePatientExpenses } from '../cash/expenses'
import { plural } from '../lib/plural'
import { inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { somText } from '../lib/time'
import type { TaskPatient } from '../tasks/TaskDialog'
import { draftOf, useLabOrders, useOrderStatus, useSaveOrder, type LabOrder } from './api'
import { AppointmentLabOrder } from './AppointmentLabOrder'
import { withoutWork } from './fromExpense'
import { LabOrderDialog } from './LabOrderDialog'
import { PastExpenses } from './PastExpenses'
import { LabRow } from './LabRow'
import { STATUS, dueDayText, technicianPhone, technicianText, waiting } from './text'
import { useLabActions } from './useLabActions'
import './lab.css'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']

const sumOf = (list: readonly (number | undefined)[]) => list.reduce<number>((sum, x) => sum + (x ?? 0), 0)

/** Что с работами сейчас — словами под заголовком: «Коронка 36 — пришла», «Мост 14, 15, 16 — у техника, срок 14 нояб», «у техника 2, пришла 1». */
function now(orders: readonly LabOrder[]): string | null {
  const active = orders.filter((o) => o.status !== 'FITTED')
  const [one] = active
  if (!one) return null
  if (active.length === 1) return `${one.work} — ${waiting(one) ? `у техника, срок ${dueDayText(one)}` : 'пришла'}`
  const ready = active.filter((o) => !waiting(o)).length
  return [active.length - ready ? `у техника ${active.length - ready}` : null, ready ? `${plural(ready, 'пришла', 'пришли', 'пришли')} ${ready}` : null]
    .filter(Boolean).join(', ')
}

/**
 * «Лаборатория» в карточке приёма (2026-12-28, владелец: «расход отдельной вкладки не нужно, только заказ в
 * лабораторию, и цену сразу в расходы в кассе»): заказы и одна кнопка «＋ Заказ в лабораторию». Цена в заказе — это и есть расход в
 * кассе, отдельно его не записывают; аренду и коммунальные — в «Кассе», не у пациента. В приёме — заказы этого приёма (сделаны из него
 * или примерка на нём), остальные — по нажатию. Расходы пациента, записанные раньше, — строками внизу: у расхода на техника «Сделать
 * заказом», остальные правят в «Кассе». Не сворачивается (владелец, 2026-12-31: «зачем скрывать и раскрывать? может сразу
 * покажем заказ в лабораторию?»): заказов нет — одна строка с кнопкой.
 *
 * Сверху — то, из-за чего приём может сорваться: примерка сегодня, а работа ещё не пришла (WhatsApp и звонок
 * технику), и работа, у которой примерка не записана.
 */
export function LabSection({ me, patient, appointment: a, doctorId, money, canOrder = true, quiet = false, ordering = false, onOrdered }: {
  me: Me
  patient: TaskPatient
  /** Приём, из карточки которого открыли: его зубы — в новую работу, его время — примерка */
  appointment?: Appointment
  doctorId?: number
  /** Видит расходы по пациенту: врач и руководитель; ассистенту и регистратуре — работы без сумм */
  money: boolean
  /** Может отдать работу технику; нет — раздел виден, только если заказы есть */
  canOrder?: boolean
  /** До прихода пациента: заказов нет — строки нет, новый заказ — из «⋯» карточки (владелец, 2026-12-29) */
  quiet?: boolean
  /** Новый заказ попросили снаружи («⋯ → Заказ в лабораторию») */
  ordering?: boolean
  onOrdered?: () => void
}) {
  const list = useLabOrders({ patientId: patient.id }, patient.id > 0)
  const spent = usePatientExpenses(patient.id, money)
  const { actions, dialogs, error, busyId } = useLabActions(me)
  const status = useOrderStatus()
  const save = useSaveOrder()
  const [adding, setAdding] = useState(false)
  const [all, setAll] = useState(false)

  const orders = list.data ?? []
  const loose = withoutWork(spent.data, list.data)
  const active = orders.filter((o) => o.status !== 'FITTED')
  const old = orders.filter((o) => o.status === 'FITTED').sort((x, y) => (y.fittedAt ?? y.createdAt).localeCompare(x.fittedAt ?? x.createdAt))
  const fitting = a ? orders.filter((o) => o.fittingAppointmentId === a.id) : []
  const main = a ? [...active, ...old].filter((o) => o.appointmentId === a.id || o.fittingAppointmentId === a.id) : active
  const rest = [...active, ...old].filter((o) => !main.includes(o))
  const shown = all ? [...main, ...rest] : main
  const upcoming = a != null && (a.status === 'SCHEDULED' || a.status === 'REQUESTED') && a.startAt > new Date().toISOString()
  const unassigned = upcoming ? orders.filter((o) => o.status !== 'FITTED' && o.fittingAppointmentId == null) : []

  const arrive = (o: LabOrder) => status.mutate({ id: o.id, status: 'READY' })
  const open = (o: LabOrder) => (
    <button type="button" className="link appt-lab-open" onClick={() => actions.onEdit?.(o)} aria-label={`Открыть заказ: ${o.work}`}>{o.work}</button>
  )
  const owed = sumOf(main.map((o) => (o.paid ? 0 : o.priceSom)))
  const total = sumOf(main.map((o) => o.priceSom))
  const meta = total ? somText(total) : main.length ? `${main.length} ${plural(main.length, 'заказ', 'заказа', 'заказов')}` : undefined
  // Из этого приёма ничего не заказывали, а у техника работы пациента есть — скажем, какие
  const others = main.length ? null : now(rest)
  const sub = [others && `другие заказы: ${others}`, owed ? `не оплачено ${somText(owed)}` : null].filter(Boolean).join(' · ')

  const alerts = fitting.some(waiting) || unassigned.length > 0 ? (
    <section className="appt-lab" aria-label="Лаборатория на этот приём">
      {fitting.filter(waiting).map((o) => {
        const phone = technicianPhone(o)
        return (
          <div key={o.id} className="appt-lab-item late">
            <p className="appt-lab-line">🦷 <strong>{open(o)}</strong> — {STATUS[o.status]}</p>
            <p className="appt-lab-warn" role="alert">
              Работа ещё не пришла{o.labName ? ` из «${o.labName}»` : ''}{o.overdue ? ' — срок прошёл' : ''}.{phone ? ' Позвоните технику.' : ''}
            </p>
            <p className="row appt-lab-actions">
              {phone && (
                <a className="btn small" href={whatsappUrl(phone, technicianText(o))} target="_blank" rel="noopener noreferrer"
                  onClick={inTelegram(whatsappUrl(phone, technicianText(o)))}>💬 WhatsApp технику</a>
              )}
              {o.labPhone && <a className="btn small" href={`tel:+${o.labPhone}`} onClick={inTelegram(`tel:+${o.labPhone}`)}>Позвонить</a>}
              <button type="button" className="btn small" disabled={status.isPending} onClick={() => arrive(o)}>Пришла</button>
            </p>
          </div>
        )
      })}
      {unassigned.map((o) => (
        <p key={o.id} className="appt-lab-line hint">
          🦷 {open(o)} ({STATUS[o.status].toLowerCase()}) — примерка не записана.{' '}
          <button type="button" className="link" disabled={save.isPending}
            onClick={() => save.mutate({ id: o.id, body: draftOf(o, { fittingAppointmentId: a!.id }) })}>Примерка на этот приём</button>
        </p>
      ))}
    </section>
  ) : null

  const add = canOrder && <button type="button" className="btn tech-add" onClick={() => setAdding(true)}>＋ Заказ в лабораторию</button>
  const body = (
    <div className="tech">
      {shown.length > 0 && (
        <ul className="lab-cards" aria-label="Заказы в лабораторию">
          {shown.map((o) => (
            <LabRow key={o.id} order={o} compact showPatient={false} busy={busyId === o.id || (status.isPending && status.variables?.id === o.id)} actions={{
              ...actions,
              // Работа к этому приёму пришла — примерка уже назначена, спрашивать о ней незачем
              onStatus: (x, to) => (to === 'READY' && x.fittingAppointmentId === a?.id ? arrive(x) : actions.onStatus?.(x, to)),
            }} />
          ))}
        </ul>
      )}
      {rest.length > 0 && !all && (
        <button type="button" className="link tech-more" onClick={() => setAll(true)}>{a ? 'Другие заказы пациента' : 'Установленные'}: {rest.length}</button>
      )}
      {shown.length > 0 && add}
      {money && <PastExpenses me={me} patient={patient} doctorId={doctorId} orders={list.data} canOrder={canOrder} />}
      {(error ?? status.error) && <p className="error" role="alert">{(error ?? status.error)!.message}</p>}
    </div>
  )

  const hidden = (!canOrder || (quiet && loose.length === 0)) && orders.length === 0
  const closeNew = () => { setAdding(false); onOrdered?.() }
  return (
    <>
      {alerts}
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
      {!hidden && (
        <section className="lab-open" aria-label="Лаборатория">
          <div className="lab-open-head">
            <span className="fold-title">Лаборатория</span>
            {meta && <span className="fold-meta">{meta}</span>}
            {shown.length === 0 && add}
            {sub && <span className="fold-sub">{sub}</span>}
          </div>
          {body}
        </section>
      )}
      {(adding || ordering) && (a ? <AppointmentLabOrder me={me} appointment={a} onClose={closeNew} />
        : <LabOrderDialog me={me} preset={{ patient: { id: patient.id, fullName: patient.fullName }, doctorId, short: true }} onClose={closeNew} />)}
      {dialogs}
    </>
  )
}

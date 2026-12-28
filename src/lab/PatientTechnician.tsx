import { useState } from 'react'

import type { Schemas } from '../api/client'
import { usePatientExpenses } from '../cash/expenses'
import { EditButton } from '../layout/EditButton'
import { Fold } from '../layout/Fold'
import { ExpenseEdit } from '../lib/ExpenseEdit'
import { plural } from '../lib/plural'
import { inTelegram } from '../lib/telegram'
import { whatsappUrl } from '../lib/texts'
import { somText } from '../lib/time'
import { OtherExpenses } from '../patients/PatientExpenses'
import type { TaskPatient } from '../tasks/TaskDialog'
import { draftOf, useLabOrders, useOrderStatus, useSaveOrder, type Expense, type LabOrder } from './api'
import { AppointmentLabOrder } from './AppointmentLabOrder'
import { ExpenseLine } from './ExpenseLine'
import { forTechnician, matchOf, orderFrom, withoutWork } from './fromExpense'
import { LabOrderDialog } from './LabOrderDialog'
import { LabRow } from './LabRow'
import { STATUS, dueDayText, technicianPhone, technicianText, waiting } from './text'
import { useLabActions } from './useLabActions'
import './lab.css'

type Appointment = Schemas['AppointmentView']
type Me = Schemas['BookingViewsMe']

/** Установленных работ в списке сразу — остальные по нажатию: у давнего пациента их десятки. */
const OLD = 3

const sumOf = (list: readonly number[]) => list.reduce((sum, x) => sum + x, 0)

/** Что с работами сейчас — словами в свёрнутой строке: «Коронка 36 — пришла», «Мост 14, 15, 16 — у техника, срок 14 нояб», «у техника 2, пришла 1». */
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
 * «Техник и лаборатория» в карточке приёма и в «Деньгах» пациента (2026-12-28, владелец: «тут только расход пишется? расход технику
 * написали, а в лаборатории ничего нет»): работы пациента и деньги за них — одним местом. Работа с суммой — уже расход, второй раз
 * его не вносят; расход, записанный без работы, стоит здесь же — «Завести работу». Другие расходы по пациенту — тихой ссылкой.
 *
 * Над строкой, без раскрытия, — то, из-за чего приём может сорваться: примерка сегодня, а работа ещё не пришла (WhatsApp и звонок
 * технику), и работа, у которой примерка не записана.
 */
export function PatientTechnician({ me, patient, appointment: a, doctorId, money, canOrder = true, quiet = false, flat = false }: {
  me: Me
  patient: TaskPatient
  /** Приём, из карточки которого открыли: его зубы — в новую работу, его время — примерка */
  appointment?: Appointment
  doctorId?: number
  /** Видит расходы по пациенту: врач и руководитель; ассистенту и регистратуре — работы без сумм */
  money: boolean
  /** Может отдать работу технику */
  canOrder?: boolean
  /** Показывать, только если работы есть: до приёма, ассистенту и регистратуре */
  quiet?: boolean
  /** Без строки-раскрывашки: вкладка «Деньги» */
  flat?: boolean
}) {
  const list = useLabOrders({ patientId: patient.id }, patient.id > 0)
  const spent = usePatientExpenses(patient.id, money)
  const { actions, dialogs, error, busyId } = useLabActions(me)
  const status = useOrderStatus()
  const save = useSaveOrder()
  const [adding, setAdding] = useState(false)
  const [making, setMaking] = useState<Expense | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const [all, setAll] = useState(false)

  const orders = list.data ?? []
  const loose = withoutWork(spent.data, list.data)
  const others = (spent.data ?? []).filter((x) => !forTechnician(x.category))
  const old = orders.filter((o) => o.status === 'FITTED').sort((x, y) => (y.fittedAt ?? y.createdAt).localeCompare(x.fittedAt ?? x.createdAt))
  const shown = [...orders.filter((o) => o.status !== 'FITTED'), ...(all ? old : old.slice(0, OLD))]
  const here = a ? orders.filter((o) => o.fittingAppointmentId === a.id) : []
  const upcoming = a != null && (a.status === 'SCHEDULED' || a.status === 'REQUESTED') && a.startAt > new Date().toISOString()
  const unassigned = upcoming ? orders.filter((o) => o.status !== 'FITTED' && o.fittingAppointmentId == null) : []

  const arrive = (o: LabOrder) => status.mutate({ id: o.id, status: 'READY' })
  const open = (o: LabOrder) => (
    <button type="button" className="link appt-lab-open" onClick={() => actions.onEdit?.(o)} aria-label={`Открыть заказ: ${o.work}`}>{o.work}</button>
  )
  // Расход, похожий на уже записанную работу с ценой, — те же деньги: второй раз в сумму не идёт
  const total = sumOf(orders.map((o) => o.priceSom ?? 0)) + sumOf(loose.map((x) => (matchOf(x, orders)?.priceSom != null ? 0 : x.amountSom)))
  const owed = sumOf(orders.map((o) => (o.paid ? 0 : o.priceSom ?? 0)))
  const meta = total ? somText(total) : orders.length ? `${orders.length} ${plural(orders.length, 'работа', 'работы', 'работ')}` : list.data && (!money || spent.data) ? 'нет' : undefined
  const sub = [now(orders), owed ? `не оплачено ${somText(owed)}` : null].filter(Boolean).join(' · ')

  const alerts = here.some(waiting) || unassigned.length > 0 ? (
    <section className="appt-lab" aria-label="Лаборатория на этот приём">
      {here.filter(waiting).map((o) => {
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

  const body = (
    <div className="tech">
      {shown.length > 0 && (
        <ul className="lab-cards" aria-label="Работы у техника">
          {shown.map((o) => (
            <LabRow key={o.id} order={o} compact showPatient={false} busy={busyId === o.id || (status.isPending && status.variables?.id === o.id)} actions={{
              ...actions,
              // Работа к этому приёму пришла — примерка уже назначена, спрашивать о ней незачем
              onStatus: (x, to) => (to === 'READY' && x.fittingAppointmentId === a?.id ? arrive(x) : actions.onStatus?.(x, to)),
            }} />
          ))}
        </ul>
      )}
      {old.length > OLD && !all && <button type="button" className="link tech-more" onClick={() => setAll(true)}>Ещё установленные: {old.length - OLD}</button>}
      {loose.length > 0 && (
        <div className="tech-loose">
          <p className="hint small">Расход записан, а работы в «Лаборатории» нет:</p>
          <ul className="lab-lines" aria-label="Расходы на техника без работы">
            {loose.map((x) => (
              <li key={x.id}>
                {editing === x.id ? <ExpenseEdit expense={x} onDone={() => setEditing(null)} /> : (
                  <ExpenseLine expense={x} onWork={() => setMaking(x)}>
                    <EditButton label={`Изменить расход: ${x.category}`} onClick={() => setEditing(x.id)} />
                  </ExpenseLine>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {canOrder && <button type="button" className="btn tech-add" onClick={() => setAdding(true)}>＋ Работа технику</button>}
      {money && <OtherExpenses patient={patient} me={me} doctorId={doctorId} items={others} />}
      {(error ?? status.error) && <p className="error" role="alert">{(error ?? status.error)!.message}</p>}
    </div>
  )

  const hidden = quiet && orders.length === 0
  return (
    <>
      {alerts}
      {save.error && <p className="error" role="alert">{save.error.message}</p>}
      {hidden ? null : flat ? (
        <section className="tech-flat" aria-label="Техник и лаборатория">
          <h3>Техник и лаборатория {meta && <span className="hint num">{meta}{owed ? ` · не оплачено ${somText(owed)}` : ''}</span>}</h3>
          {body}
        </section>
      ) : <Fold title="Техник и лаборатория" meta={meta} sub={sub || undefined}>{body}</Fold>}
      {adding && (a ? <AppointmentLabOrder me={me} appointment={a} onClose={() => setAdding(false)} />
        : <LabOrderDialog me={me} preset={{ patient: { id: patient.id, fullName: patient.fullName }, doctorId, short: true }} onClose={() => setAdding(false)} />)}
      {making && <LabOrderDialog me={me} preset={orderFrom(making, patient, doctorId)} onClose={() => setMaking(null)} />}
      {dialogs}
    </>
  )
}

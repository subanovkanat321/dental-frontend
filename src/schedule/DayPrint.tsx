import type { Schemas } from '../api/client'
import { formatPhone, timeOf } from '../lib/time'
import { PrintSheet } from '../print/PrintSheet'
import { useChairs } from '../team/chairs'
import { serviceLabel } from './lineLabel'

type Appointment = Schemas['AppointmentView']

const DAY = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

/** '2026-12-09' → «среда, 9 декабря 2026 г.» */
function printDayTitle(date: string): string {
  return DAY.format(new Date(`${date}T00:00:00Z`))
}

/**
 * «🖨 Распечатать день» (2026-12-07, по разбору конкурентов): расписание дня таблицей на A4 — время, врач, кресло, пациент,
 * услуга, телефон. Лист поверх CRM (PrintSheet): в адресе ни даты с именами, ни id — данные пациентов в URL не попадают.
 * Строки — те же приёмы, что сейчас на экране «День» (врачи на экране, кэш дня), то есть только то, что сотруднику и так
 * видно: сервер уже отдал день по его правам. Отменённые не печатаем.
 */
export function DayPrint({ date, appointments, doctorName, onClose }: {
  date: string
  appointments: Appointment[]
  doctorName: (id: number) => string
  onClose: () => void
}) {
  const chairs = useChairs()
  const chairName = (id: number | undefined) => (id == null ? '' : chairs.data?.find((c) => c.id === id)?.name ?? '')
  const rows = appointments.filter((a) => a.status !== 'CANCELLED')
    .sort((x, y) => x.startAt.localeCompare(y.startAt) || doctorName(x.doctorId).localeCompare(doctorName(y.doctorId), 'ru'))
  const title = printDayTitle(date)
  return (
    <PrintSheet title={`Расписание: ${title}`} onClose={onClose}>
      {() => (
        <>
          <h1 className="day-print-title">Расписание · {title}</h1>
          {rows.length === 0 ? <p>Записей нет.</p> : (
            <table className="day-print-table">
              <thead>
                <tr><th>Время</th><th>Врач</th><th>Кресло</th><th>Пациент</th><th>Услуга</th><th>Телефон</th></tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{timeOf(a.startAt)}–{timeOf(a.endAt)}</td>
                    <td>{doctorName(a.doctorId)}</td>
                    <td>{chairName(a.chairId)}</td>
                    <td>{a.patient.fullName}{a.status === 'NO_SHOW' ? ' (неявка)' : ''}</td>
                    <td>{serviceLabel(a) ?? ''}</td>
                    <td className="nowrap">{a.patient.phone ? formatPhone(a.patient.phone) : a.patient.guardian?.phone ? formatPhone(a.patient.guardian.phone) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="day-print-count">Всего записей: {rows.length}</p>
        </>
      )}
    </PrintSheet>
  )
}

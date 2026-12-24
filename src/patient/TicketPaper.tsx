import type { TicketData } from './ticketImage'

/** Лист талона на экране, «как фискальный чек»: те же данные, что на картинке (ticketImage.ts). */
export function TicketPaper({ data: d }: { data: TicketData }) {
  return (
    <div className="ticket" role="group" aria-label={d.title}>
      <p className="ticket-clinic">{d.clinic}</p>
      {d.address && <p className="ticket-small">{d.address}</p>}
      {d.phones && d.phones.length > 0 && <p className="ticket-small">{d.phones.join(', ')}</p>}
      <hr className="ticket-rule" />
      <h2 className="ticket-title">{d.title}</h2>
      {d.pending && <p className="ticket-small">{d.pending}</p>}
      <p className="ticket-when">{d.when}</p>
      {d.doctor && <p><b>{d.doctorLabel}:</b> {d.doctor}</p>}
      {d.service && <p><b>{d.serviceLabel}:</b> {d.service}</p>}
      <hr className="ticket-rule" />
      <p className="ticket-small">{d.memo}</p>
    </div>
  )
}

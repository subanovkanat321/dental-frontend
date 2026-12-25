import type { Schemas } from '../api/client'
import { initials, whenAt, type Lang, type T } from './i18n'

type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']

/**
 * «Семья» пациента: кто в ней и у кого когда приём (2026-12-25). Строка — человек, ближайший приём и действие: есть запись —
 * открыть её, нет — «Записать». Своя строка — тоже: семью смотрят целиком. Взрослых со своим Telegram сервер не отдаёт: их
 * записи видят только они сами. wards — кого клиника завела с этим человеком представителем: их записывает клиника.
 */
export function FamilyVisits({ t, lang, me, bookings, onOpen, onBook }: {
  t: T; lang: Lang; me: Me; bookings: Booking[]; onOpen: (id: number) => void
  /** имя родственника; null — себя */
  onBook: (name: string | null) => void
}) {
  const relatives = me.relatives ?? []
  const wards = me.wards ?? []
  // Приёмы идут ближайшими вперёд — у человека первый и есть ближайший
  const own = bookings.find((b) => b.self)
  const of = (id: number) => bookings.find((b) => b.patientId === id)
  const rows: { key: string; name: string; note?: string; visit?: Booking; book?: () => void }[] = [
    { key: 'me', name: me.fullName ?? t('familyMe'), note: me.fullName ? t('familyMe') : undefined, visit: own, book: () => onBook(null) },
    ...relatives.map((r) => ({ key: `r${r.id}`, name: r.fullName ?? '', note: r.relation ? t(`rel${r.relation}`) : undefined,
      visit: of(r.id), book: me.bookingEnabled ? () => onBook(r.fullName ?? null) : undefined })),
    ...wards.map((w) => ({ key: `w${w.id}`, name: w.fullName ?? '', note: t('profileWard'), visit: of(w.id) })),
  ]
  return (
    <ul className="profile-family">
      {rows.map(({ key, name, note, visit, book }) => (
        <li key={key}>
          <span className="doctor-initials" aria-hidden="true">{initials(name)}</span>
          <span className="family-who">
            <span><strong>{name}</strong>{note && <span className="hint"> · {note}</span>}</span>
            {visit
              ? <span>📅 {whenAt(lang, visit.startAt!)}{visit.status === 'REQUESTED' && <span className="hint"> · {t('requested')}</span>}</span>
              // Приёмы подопечных сервер сюда не отдаёт — «Записи нет» было бы неправдой
              : book && <span className="hint">{t('familyNoVisit')}</span>}
          </span>
          {visit
            ? <button type="button" className="btn" aria-label={`${t('homeDetails')}: ${name}`} onClick={() => onOpen(visit.id)}>{t('homeDetails')}</button>
            : book && <button type="button" className="btn" aria-label={`${t('familyBook')}: ${name}`} onClick={book}>{t('familyBook')}</button>}
        </li>
      ))}
    </ul>
  )
}

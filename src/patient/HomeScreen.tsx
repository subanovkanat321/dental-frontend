import { useMutation } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { haptic } from '../lib/telegram'
import { BackButton } from '../lib/MainButton'
import { doctorAbout } from '../lib/doctorAbout'
import { languagesText, speaksMore } from '../lib/doctorLanguages'
import { initials, serviceEmoji, whenAt, type Lang, type T } from './i18n'
import { BookingLinks } from './BookingLinks'
import { PrepareTips } from './care/PrepareTips'
import { BrushHome } from './care/BrushHome'

type Me = Schemas['BookingViewsMe']
type Booking = Schemas['BookingViewsBooking']

export type HomeActions = {
  /** Открыть запись («Подробнее») */
  open: (id: number) => void
  move: (id: number) => void
  /** «🎫 Талон» — экран талона */
  ticket: (id: number) => void
  /** «Мои записи» — список */
  all: () => void
  book: () => void
  /** «Чистка зубов» — таймер (BrushScreen) */
  brush?: () => void
  doctors: () => void
  clinic: () => void
  /** Запись отменили — свежий me и подтверждение */
  cancelled: (id: number) => void
  errorText: (e: unknown) => string
}

/**
 * Главная Mini App (идеи с zenova-med.com, 2026-12-02): вверху — «Ваш ближайший приём» (врач и его специальность, когда —
 * по Бишкеку, услуга, клиника, статус; «Подробнее», «Перенести», «Отменить» вторым нажатием), под ним — четыре быстрых
 * действия: записаться, врачи клиники, мои записи, клиника. Записей нет — приглашение записаться. Это первый экран
 * пациента, у которого есть запись; без записи первым остаётся сама запись — так короче.
 */
export function HomeScreen({ t, lang, me, bookings, top, family, bottom, actions }: {
  t: T; lang: Lang; me: Me; bookings: Booking[]; top?: ReactNode
  /** «Семья»: у кого когда приём — сразу под своей записью */
  family?: ReactNode
  /** под быстрыми действиями — «Для вас» (care/ForYou) */
  bottom?: ReactNode
  actions: HomeActions
}) {
  const first = (me.fullName ?? '').trim().split(/\s+/)[0] ?? ''
  const nearest = bookings[0]
  // Четвёртое — подсказка при наведении на ноутбуке (title): что откроется
  const quick: [string, string, () => void, string][] = [
    ['📅', t('qBook'), actions.book, t('qBookHint')],
    ['🧑‍⚕️', t('qDoctors'), actions.doctors, t('qDoctorsHint')],
    ['🗂️', t('qBookings'), actions.all, t('qBookingsHint')],
    ['🏥', t('qClinic'), actions.clinic, t('qClinicHint')],
  ]
  return (
    <section className="screen home">
      <BackButton onBack={null} />
      <h1>{first ? t('homeHello', { name: first }) : t('homeHelloAnon')}</h1>
      {top}
      {/* На ноутбуке — две колонки: запись и быстрые действия слева, «Для вас» справа; на телефоне — одна колонка, как было */}
      <div className="home-columns">
        <div className="home-main">
          {nearest ? <NextCard t={t} lang={lang} me={me} b={nearest} count={bookings.length} actions={actions} />
            : (
              <section className="booking-card home-next" aria-label={t('homeNone')}>
                <h2>{t('homeNone')}</h2>
                <p className="hint">{t('homeNoneHint')}</p>
                <button type="button" className="btn primary" onClick={actions.book}>{t('qBook')}</button>
              </section>
            )}
          {family}
          {actions.brush && <BrushHome t={t} onClick={actions.brush} />}
          <nav className="quick-actions" aria-label={t('quick')}>
            {quick.map(([icon, label, go, hint]) => (
              <button key={label} type="button" className="quick-action" onClick={go} title={hint}>
                <span className="quick-icon" aria-hidden="true">{icon}</span>
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
        {bottom && <div className="home-side">{bottom}</div>}
      </div>
    </section>
  )
}

/** Карточка ближайшей записи. Отмена — вторым нажатием за 5 секунд, как на экране записи. */
function NextCard({ t, lang, me, b, count, actions }: { t: T; lang: Lang; me: Me; b: Booking; count: number; actions: HomeActions }) {
  const doctor = (me.doctors ?? []).find((d) => d.id === b.doctorId)
  const name = doctor?.fullName ?? b.doctorName ?? ''
  const clinic = me.clinic?.brandName || me.clinic?.name || ''
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => setSure(false), 5000)
    return () => clearTimeout(timer)
  }, [sure])
  const cancel = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/booking/cancel', { params: { query: { appointmentId: b.id } } })),
    onSuccess: () => {
      haptic('success')
      actions.cancelled(b.id)
    },
    onError: () => haptic('error'),
  })
  const title = b.self === false ? t('homeNextOf', { name: b.patientName ?? '' }) : t('homeNext')
  return (
    <section className="booking-card home-next" aria-label={title}>
      <h2 className="home-next-title">{title}</h2>
      <div className="home-doctor">
        {doctor?.photoUrl ? <img src={doctor.photoUrl} alt="" width={56} height={56} />
          : <span className="doctor-initials" aria-hidden="true">{initials(name)}</span>}
        <div>
          <strong>{name}</strong>
          {doctor?.specialty && <div className="hint">{doctor.specialty}</div>}
        </div>
      </div>
      <p className="big">📅 {whenAt(lang, b.startAt!)}</p>
      <div>{serviceEmoji(b.serviceName)} {b.serviceName || t('defaultService')}</div>
      {clinic && <div className="hint">🏥 {clinic}</div>}
      <p><span className={b.status === 'SCHEDULED' ? 'status tone-ok' : 'status tone-wait'}>
        {b.status === 'SCHEDULED' ? t('scheduled') : b.status === 'REQUESTED' ? t('requested') : b.status}</span></p>
      <div className="home-next-actions">
        <button type="button" className="btn primary" onClick={() => actions.open(b.id)}>{t('homeDetails')}</button>
        <button type="button" className="btn" onClick={() => actions.move(b.id)}>{t('homeMove')}</button>
      </div>
      <PrepareTips t={t} service={b.serviceName} />
      <BookingLinks t={t} b={b} clinic={me.clinic} doctorName={name} onTicket={() => actions.ticket(b.id)} />
      <button type="button" className="link home-cancel" disabled={cancel.isPending}
        onClick={() => (sure ? cancel.mutate() : setSure(true))}>{sure ? t('cancelSure') : t('cancel')}</button>
      {cancel.error && <p className="error" role="alert">{actions.errorText(cancel.error)}</p>}
      {count > 1 && <button type="button" className="link" onClick={actions.all}>{t('homeAll', { n: count })} ›</button>}
    </section>
  )
}

/** «Врачи клиники»: фото, специальность, языки приёма, пара слов о себе — и «Записаться» сразу к этому врачу. */
export function DoctorsScreen({ t, lang, me, top, onBack, onBook }: {
  t: T; lang: Lang; me: Me; top?: ReactNode; onBack: () => void; onBook: (doctorId: number) => void
}) {
  const doctors = me.doctors ?? []
  return (
    <section className="screen">
      <BackButton onBack={onBack} />
      <h1>{t('doctorsTitle')}</h1>
      {top}
      <ul className="my-bookings">
        {doctors.map((d) => (
          <li key={d.id}>
            <div className="doctor-card doctor-row">
              {d.photoUrl ? <img src={d.photoUrl} alt="" width={64} height={64} />
                : <span className="doctor-initials" aria-hidden="true">{initials(d.fullName)}</span>}
              <span className="doctor-card-text">
                <strong>{d.fullName}</strong>
                {d.specialty && <span className="hint">{d.specialty}</span>}
                {speaksMore(d.languages) && <span className="hint">🗣 {languagesText(d.languages, lang)}</span>}
                <span className="hint">{doctorAbout(d.about, d, lang)}</span>
                <button type="button" className="btn" aria-label={t('doctorBookTo', { name: d.fullName ?? '' })}
                  onClick={() => onBook(d.id)}>{t('doctorBook')}</button>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { api, unwrap, type ApiError } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { Loading } from '../../layout/Loading'
import { LineIcon } from '../../layout/LineIcon'
import { haptic } from '../../lib/telegram'
import { PrepareTips } from '../care/PrepareTips'
import { whenAt } from '../i18n'
import { ClinicContactCard } from './Clinics'
import { useInClinic, useSmile } from './data'
import { Deposit } from './Deposit'
import { bookingsOf, errorText, patchBooking, withoutBooking, type Booking, type Ctx, type Me } from './model'
import { soonOf } from './people'
import { PaAvatar, PaCard, PaDay, PaPage, PaRow, PaStatus } from './ui'
import { VisitLinks } from './VisitLinks'
import { lower } from './when'

/** Приём по номеру. Среди записей выбранной клиники его нет — он в другой клинике, отменён или уже прошёл. */
export function Visit({ ctx, id }: { ctx: Ctx; id: number }) {
  const b = bookingsOf(ctx.me).find((x) => x.id === id)
  return b ? <VisitCard ctx={ctx} b={b} /> : <NoVisit ctx={ctx} id={id} />
}

/** Приём в другой клинике — кнопка «открыть её», а не «записи нет»: человек решил бы, что его отменили. Нет нигде — так и говорим. */
function NoVisit({ ctx, id }: { ctx: Ctx; id: number }) {
  const { me, t, lang } = ctx
  const smile = useSmile()
  const open = useInClinic(ctx)
  const there = soonOf(me, smile.data).find((s) => s.id === id)
  return (
    <PaPage title={t('paVisits')}>
      {there ? (
        <EmptyState title={t('elsewhere', { clinic: there.clinicName ?? '', when: lower(whenAt(lang, there.startAt)) })}
          action={<button type="button" className="btn primary" disabled={open.isPending} onClick={() => open.mutate({ clinicId: there.clinicId, here: false, to: { name: 'booking', id } })}>{t('elsewhereOpen')}</button>}>
          {there.serviceName}
        </EmptyState>
      ) : smile.isPending ? <Loading text={t('loading')} offlineText={t('offlineWait')} /> : (
        <EmptyState title={t('paVisitGone')} action={<button type="button" className="btn primary" onClick={() => ctx.instead({ name: 'visits' })}>{t('paAllVisits')}</button>}>{t('paVisitGoneHint')}</EmptyState>
      )}
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
    </PaPage>
  )
}

/** Одна запись (своя или ребёнка): когда, что, подтверждена ли; предоплата, «хочу раньше», перенести, отменить. */
function VisitCard({ ctx, b }: { ctx: Ctx; b: Booking }) {
  const { me, t, lang } = ctx
  const client = useQueryClient()
  const doctor = (me.doctors ?? []).find((d) => d.id === b.doctorId)
  const doctorName = doctor?.fullName ?? b.doctorName ?? ''
  const query = { params: { query: { appointmentId: b.id } } }
  // Старый сервер: «в листе ожидания» — общий флаг me.waiting
  const waiting = b.waiting ?? me.waiting
  const [sure, setSure] = useState(false)
  // «Точно отменить?» — ненадолго: через 5 секунд кнопка снова обычная, случайное второе нажатие позже не отменит
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => setSure(false), 5000)
    return () => clearTimeout(timer)
  }, [sure])
  const cancel = useMutation<unknown, ApiError>({
    mutationFn: () => unwrap(api.POST('/api/patient/booking/cancel', query)),
    onSuccess: () => {
      haptic('success')
      // Сразу без этой записи, пока «кто я» не пришёл заново
      client.setQueryData<Me>(['me'], (old) => (old ? withoutBooking(old, b.id) : old))
      ctx.reload(t('cancelled'))
    },
  })
  const waitlist = useMutation<unknown, ApiError, boolean>({
    mutationFn: (join) => unwrap(join ? api.POST('/api/patient/waitlist', query) : api.DELETE('/api/patient/waitlist', query)),
    onSuccess: (_r, join) => {
      haptic('success')
      client.setQueryData<Me>(['me'], (old) => (old ? { ...patchBooking(old, b.id, (x) => ({ ...x, waiting: join })),
        waiting: old.booking?.id === b.id ? join : old.waiting } : old))
    },
  })
  const error = cancel.error ?? waitlist.error
  const title = b.self === false ? t('bookingOf', { name: b.patientName ?? '' }) : t('yourBooking')
  return (
    <PaPage title={title} sub={t('waitingYou')} className="pa-visit-page">
      <div className="pa-cols">
        <div className="pa-col">
          <section className="pa-card pa-visit-main" aria-label={title}>
            <div className="pa-next-top">
              <PaDay startAt={b.startAt!} lang={lang} />
              <div className="pa-next-when"><strong>{whenAt(lang, b.startAt!)}</strong><span>{b.serviceName || t('defaultService')}</span><PaStatus status={b.status} t={t} /></div>
            </div>
            <div className="pa-next-who"><PaAvatar name={doctorName} photoUrl={doctor?.photoUrl} />
              <div><strong>{doctorName}</strong>{doctor?.specialty && <span>{doctor.specialty}</span>}</div></div>
            {b.status === 'REQUESTED' && <p className="pa-hint">{t('requested')}</p>}
            {b.comment && <p className="pa-quote"><LineIcon name="note" size={16} />{b.comment}</p>}
            {b.promoCode && <p className="pa-quote"><LineIcon name="tag" size={16} />{t('promoBooking', { code: b.promoCode })}</p>}
            <VisitLinks t={t} b={b} clinic={me.clinic} doctorName={doctorName} onTicket={() => ctx.go({ name: 'ticket', id: b.id })} full />
          </section>
          {b.depositStatus && <Deposit ctx={ctx} b={b} />}
          <PaRow icon="calendar" tone="visits" title={t('moveOther')} onClick={() => ctx.go({ name: 'reschedule', id: b.id })} />
          {waiting ? (
            <div className="pa-card waitlist-on">
              <p className="pa-with-ico"><LineIcon name="bell" size={18} />{t('waitlistOn')}</p>
              <button type="button" className="link" disabled={waitlist.isPending} onClick={() => waitlist.mutate(false)}>{t('waitlistLeave')}</button>
            </div>
          ) : <PaRow icon="bell" tone="bonuses" title={t('waitlistJoin')} disabled={waitlist.isPending} onClick={() => waitlist.mutate(true)} />}
          {error && <p className="error" role="alert">{errorText(t, error, me.clinicContact)}</p>}
        </div>
        <div className="pa-col">
          <PaCard label={t('prepTitle')} className="pa-prep"><PrepareTips t={t} service={b.serviceName} /></PaCard>
          <ClinicContactCard ctx={ctx} route={false} />
          <button type="button" className="pa-add" onClick={() => ctx.go({ name: 'book' })}><LineIcon name="plus" size={20} />{t('bookAnother')}</button>
          <div className="pa-danger">
            {/* Отмена — вторым нажатием: случайно отменить запись к врачу обидно */}
            <button type="button" className="btn danger" disabled={cancel.isPending} onClick={() => (sure ? cancel.mutate() : setSure(true))}>{sure ? t('cancelSure') : t('cancel')}</button>
            <p className="pa-hint">{t('paCancelHint')}</p>
          </div>
        </div>
      </div>
    </PaPage>
  )
}

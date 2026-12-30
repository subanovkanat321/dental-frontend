import { lazy, Suspense, useState } from 'react'

import type { TopicSlug } from '../../learn/catalog'
import { LineIcon } from '../../layout/LineIcon'
import { useMedia } from '../../lib/useMedia'
import { BrushHome } from '../care/BrushHome'
import { ForYou } from '../care/ForYou'
import { PlanProgress } from '../care/PlanProgress'
import { showsProgress } from '../care/progress'
import { whenAt } from '../i18n'
import { PatientPushCard } from '../PatientPushCard'
import { attentionOf } from './attention'
import { AttentionList } from './AttentionList'
import { ClinicContactCard } from './Clinics'
import { useInClinic, usePapers, usePlans, useSmile } from './data'
import { FamilyStrip } from './Family'
import { errorText, type Booking, type Ctx } from './model'
import { callName } from './names'
import { WIDE } from './nav'
import { peopleOf, soonOf, type Soon } from './people'
import { SoonCard } from './SoonCard'
import { ClinicRequestCards } from './ClinicRequests'
import { TimeRequestCard } from './TimeRequests'
import { PaAvatar, PaCard, PaDay, PaStatus } from './ui'
import { useBookNext } from './useBookNext'
import { VisitLinks } from './VisitLinks'
import { atTime, daysText, daysUntil } from './when'

const LessonDialog = lazy(() => import('../../learn/LessonDialog'))

/** Сколько ещё приёмов под ближайшим: остальные — в «Приёмах». */
const MORE = 3

/**
 * Главная приложения пациента: по имени, когда ближайший приём (в любой клинике), что ждёт решения, приёмы семьи, лечение и уход.
 * Первое на экране — то, ради чего открывают чаще всего: время приёма и «Перенести». Нет записи — приглашение записаться.
 */
export function Home({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const wide = useMedia(WIDE)
  const smile = useSmile().data
  const plans = usePlans().data
  const papers = usePapers().data
  const soon = soonOf(me, smile)
  const nearest = soon[0]
  const own = soon.find((s) => s.self)
  const people = peopleOf(me, smile)
  // Каждый приём и каждый осмотр — на главной один раз: ближайший — наверху, остальных — в «Семье», и только лишние — в «Ещё приёмах»
  const family = people.length > 1 ? people.filter((p) => !p.next || !nearest || !sameVisit(p.next, nearest)) : []
  const more = soon.slice(1).filter((s) => !family.some((p) => p.next && sameVisit(p.next, s)))
  const alerts = attentionOf({ me, smile, plans, papers }).filter((a) => a.kind !== 'checkup' || !family.some((p) => p.checkup === a.checkup))
  const plan = plans?.find((p) => showsProgress(p) && p.progress?.next)
  const next = useBookNext(ctx)
  // Урок открываем внутри приложения: ссылка через openLink на iPhone в Mini App бывала «глухой»
  const [lesson, setLesson] = useState<TopicSlug | null>(null)
  const name = callName(me.fullName)
  const days = own ? daysUntil(own.startAt) : null
  const lead = days == null ? (nearest ? t('paFamilyVisitLead', { when: whenAt(lang, nearest.startAt).toLowerCase() }) : t('paNoVisitLead'))
    : days <= 0 ? t('paToday') : days === 1 ? t('paTomorrow') : t('paInDays', { n: daysText(t, days) })
  const treatment = plan && <PlanProgress plan={plan} t={t} busy={next.busy} onBook={() => void next.start(plan)} onOpen={() => ctx.go({ name: 'plan', id: plan.id })} />
  const strip = <FamilyStrip ctx={ctx} people={family} alone={people.length < 2} />
  const care = <BrushHome t={t} onClick={() => ctx.go({ name: 'brush' })} />
  const forYou = <ForYou t={t} lang={lang} actions={{ teeth: () => ctx.go({ name: 'teeth' }), learn: (slug) => setLesson(slug as TopicSlug) }} />
  return (
    <section className="screen pa-page pa-home">
      <header className="pa-head">
        <div className="pa-head-text"><h1>{name ? t('homeHello', { name }) : t('homeHelloAnon')}</h1><p className="pa-sub">{lead}</p></div>
      </header>
      <div className="pa-cols">
        <div className="pa-col">
          {nearest ? <NextVisit ctx={ctx} s={nearest} /> : <NoVisit ctx={ctx} />}
          <TimeRequestCard ctx={ctx} />
          <ClinicRequestCards ctx={ctx} />
          <AttentionList ctx={ctx} items={alerts} />
          {next.error && <p className="error" role="alert">{errorText(t, next.error, me.clinicContact)}</p>}
          {more.length > 0 && (
            <PaCard title={t('paAlso')} icon="calendar" tone="visits" more={<button type="button" className="link" onClick={() => ctx.go({ name: 'visits' })}>{t('paAllVisits')}</button>}>
              <ul className="pa-visits">{more.slice(0, MORE).map((s) => <SoonCard key={`${s.clinicId ?? 0}-${s.id}`} ctx={ctx} s={s} who />)}</ul>
            </PaCard>
          )}
          {treatment}
          {wide && forYou}
          {!wide && strip}
        </div>
        <div className="pa-col">
          {wide && strip}
          <PatientPushCard t={t} patientLogin={me.patientLogin} />
          {care}
          {wide && <ClinicContactCard ctx={ctx} route={!nearest?.booking} />}
          {!wide && forYou}
        </div>
      </div>
      {lesson && <Suspense fallback={null}><LessonDialog topic={lesson} lang={lang} onClose={() => setLesson(null)} /></Suspense>}
    </section>
  )
}

const sameVisit = (a: Soon, b: Soon) => a.id === b.id && a.here === b.here

/** Записей впереди нет: клиника выбрана — записаться в ней, не выбрана — найти стоматолога. */
function NoVisit({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const find = Boolean(me.clinicChoices?.length)
  return (
    <section className="pa-next is-empty" aria-label={t('homeNone')}>
      <span className="pa-next-ico" aria-hidden="true"><LineIcon name="calendar" size={30} /></span>
      <h2>{t('homeNone')}</h2>
      <p>{find ? t('noBookingsHint') : t('homeNoneHint')}</p>
      <div className="pa-next-actions">
        <button type="button" className="btn pa-on-dark" onClick={() => ctx.go(find ? { name: 'find' } : { name: 'book' })}>{find ? t('findTitle') : t('paBook')}</button>
      </div>
    </section>
  )
}

/** «Ваш ближайший приём» — главная карточка: дата крупно, врач, клиника и частые действия. */
function NextVisit({ ctx, s }: { ctx: Ctx; s: Soon }) {
  const { me, t, lang } = ctx
  const open = useInClinic(ctx)
  const doctor = s.here ? (me.doctors ?? []).find((d) => d.id === s.doctorId) : undefined
  const name = doctor?.fullName ?? s.doctorName ?? ''
  const title = s.self ? t('homeNext') : t('homeNextOf', { name: s.name ?? '' })
  const address = s.here ? me.clinic?.address : undefined
  const to = (screen: 'booking' | 'reschedule') => () => open.mutate({ clinicId: s.clinicId, here: s.here, to: { name: screen, id: s.id } })
  return (
    <section className="pa-next" aria-label={title}>
      <h2>{title}</h2>
      <div className="pa-next-top">
        <PaDay startAt={s.startAt} lang={lang} tone="hero" />
        <div className="pa-next-when">
          <strong>{whenAt(lang, s.startAt)}</strong>
          <span>{s.serviceName || t('defaultService')}</span>
        </div>
      </div>
      <div className="pa-next-who">
        <PaAvatar name={name} photoUrl={doctor?.photoUrl} />
        <div><strong>{name}</strong><span>{[doctor?.specialty, s.clinicName].filter(Boolean).join(' · ')}</span>{address && <span>{address}</span>}</div>
      </div>
      <p className="pa-next-status"><PaStatus status={s.status} t={t} />{!s.here && <span className="pa-tag">{t('paOtherClinic')}</span>}</p>
      <div className="pa-next-actions">
        <button type="button" className="btn pa-on-dark" disabled={open.isPending} onClick={to('booking')}>{t('homeDetails')}</button>
        <button type="button" className="btn pa-glass" disabled={open.isPending} onClick={to('reschedule')}>{t('homeMove')}</button>
      </div>
      {s.booking && <NextLinks ctx={ctx} b={s.booking} doctorName={name} />}
      <span className="sr-only">{atTime(t, s.startAt)}</span>
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
    </section>
  )
}

function NextLinks({ ctx, b, doctorName }: { ctx: Ctx; b: Booking; doctorName: string }) {
  return <VisitLinks t={ctx.t} b={b} clinic={ctx.me.clinic} doctorName={doctorName} onTicket={() => ctx.go({ name: 'ticket', id: b.id })} />
}

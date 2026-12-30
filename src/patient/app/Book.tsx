import { api, unwrap } from '../../api/client'
import { EmptyState } from '../../layout/EmptyState'
import { useMedia } from '../../lib/useMedia'
import type { FindPreset } from '../FindScreen'
import { whenAt } from '../i18n'
import { BookingWizard } from '../Wizard'
import { AskTime } from './AskTime'
import { nextBraces } from './attention'
import { AttentionList } from './AttentionList'
import { BookContacts } from './BookContacts'
import { BranchPicker, ClinicContactCard, ClinicSwitch, Support } from './Clinics'
import { useInClinic, useSmile } from './data'
import { callText, daysOf, errorText, type Ctx } from './model'
import { WIDE } from './nav'
import { TimeRequestCard } from './TimeRequests'
import { PaAvatar, PaHead, PaRow } from './ui'
import { lower } from './when'

/**
 * Запись — пошаговый мастер (Wizard): услуга → врач (или «любой свободный») → дата → время → кого записываем, имя, телефон из
 * Telegram, согласие → «Записаться». На компьютере рядом — клиника с телефоном: не нашёл времени — позвонил.
 */
export function Book({ ctx, doctorId, serviceId, preset, forName, only = false }: {
  ctx: Ctx; doctorId?: number; serviceId?: number; preset?: FindPreset
  /** кого записываем — имя родственника («следующая коррекция» ребёнка) */
  forName?: string
  /** только к doctorId (личная ссылка врача): других врачей в записи нет — шаг «Врач» пропадает сам */
  only?: boolean
}) {
  const { me, t, lang } = ctx
  const wide = useMedia(WIDE)
  if (!me.bookingEnabled || me.clinic?.settingUp) return <BookingClosed ctx={ctx} />
  const all = me.doctors ?? []
  const locked = only ? all.filter((d) => d.id === doctorId) : []
  const doctors = locked.length ? locked : all
  const one = doctors.length === 1 ? doctors[0] : undefined
  const by = (id: number | null) => (id == null ? {} : { doctorId: id })
  const head = (
    <>
      <PaHead title={t('bookTitle')} sub={doctors.length > 1 ? t('pickDoctorSub') : t('pickServiceSub')} actions={<ClinicSwitch ctx={ctx} />} />
      {/* Пришёл к своему врачу или на найденное окно — филиал уже выбран */}
      {doctorId == null && !preset && <BranchPicker ctx={ctx} />}
      {one && (
        <div className="pa-card pa-doctor is-line">
          <PaAvatar name={one.fullName} photoUrl={one.photoUrl} />
          <div className="pa-row-text"><strong>{one.fullName}</strong><span className="pa-hint">{one.about || one.specialty}</span></div>
        </div>
      )}
    </>
  )
  return (
    <div className="pa-page pa-book">
      {wide && head}
      <div className="pa-cols">
        <div className="pa-col">
          <BookingWizard t={t} lang={lang} audience={me.audience} services={me.services ?? []} doctors={doctors} doctorServices={me.doctorServices}
            length={daysOf(me)} initialDoctor={doctorId} initialService={serviceId} initial={preset} onExit={ctx.back}
            loadFreeDays={(d, serviceTypeId) => unwrap(api.GET('/api/patient/free-days', { params: { query: { serviceTypeId, ...by(d) } } }))}
            loadSlots={(date, d, serviceTypeId) => unwrap(api.GET('/api/patient/slots', { params: { query: { date, serviceTypeId, ...by(d) } } }))}
            loadShortDays={(d, serviceTypeId) => unwrap(api.GET('/api/patient/short-days', { params: { query: { serviceTypeId, ...by(d) } } }))}
            noneSoon={`${t('noFreeSoon')} ${callText(t, me.clinicContact)}`} errorText={(e) => errorText(t, e, me.clinicContact)}
            askTime={(args) => <AskTime ctx={ctx} {...args} />}
            intro={wide ? undefined : <>{head}{!preset && <BeforeBooking ctx={ctx} />}<TimeRequestCard ctx={ctx} /></>}
            outro={wide ? undefined : <><ClinicContactCard ctx={ctx} /><Support ctx={ctx} /></>}
            contacts={(args) => <BookContacts ctx={ctx} {...args} forName={forName} />} />
        </div>
        {wide && <div className="pa-col">{!preset && <BeforeBooking ctx={ctx} />}<ClinicContactCard ctx={ctx} /><TimeRequestCard ctx={ctx} /><Support ctx={ctx} /></div>}
      </div>
    </div>
  )
}

/**
 * Что стоит знать до записи: приём уже есть в другой клинике — открыть его; пора на следующую коррекцию брекетов —
 * «через месяц в это же время» одним нажатием, а не всем мастером. Без записей впереди этот экран — первый.
 */
function BeforeBooking({ ctx }: { ctx: Ctx }) {
  const { me, t, lang } = ctx
  const open = useInClinic(ctx)
  const next = nextBraces(me, useSmile().data)
  const other = me.elsewhere
  const b = other?.booking
  return (
    <>
      {b?.startAt && (
        <PaRow icon="calendar" tone="visits" title={t('elsewhere', { clinic: other?.clinicName ?? '', when: lower(whenAt(lang, b.startAt)) })} hint={t('elsewhereOpen')}
          disabled={open.isPending} onClick={() => open.mutate({ clinicId: other?.clinicId, here: false, to: { name: 'booking', id: b.id } })} />
      )}
      {open.error && <p className="error" role="alert">{errorText(t, open.error, me.clinicContact)}</p>}
      {next && <AttentionList ctx={ctx} items={[{ kind: 'braces', next }]} />}
    </>
  )
}

/** Онлайн-записи сейчас нет (выключена или клиника ещё настраивается) — как записаться иначе; остальные разделы работают. */
function BookingClosed({ ctx }: { ctx: Ctx }) {
  const { me, t } = ctx
  const off = !me.bookingEnabled
  const phone = me.clinicContact
  return (
    <div className="pa-page pa-narrow">
      <PaHead title={t('bookTitle')} actions={<ClinicSwitch ctx={ctx} />} />
      <div role="status">
        <EmptyState title={off ? t('serviceBot') : t('settingUp').replace(/\.$/, '')}>{phone && (off ? t('bookBy', { phone }) : t('callClinic', { phone }))}</EmptyState>
      </div>
      <ClinicContactCard ctx={ctx} />
    </div>
  )
}

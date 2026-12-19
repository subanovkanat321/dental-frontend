import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'
import { dateOf, somText } from '../lib/time'
import { haptic, openLink } from '../lib/telegram'
import { BackButton } from '../lib/MainButton'
import { Loading } from '../layout/Loading'
import { EmptyState } from '../layout/EmptyState'
import { CareEntry } from './care/CareEntry'
import { FindMyVisits } from './care/FindMyVisits'
import { PlanProgress } from './care/PlanProgress'
import { showsProgress } from './care/progress'
import { BrushEntry } from './care/BrushEntry'
import { dateYear, initials, monthTitle, serviceEmoji, whenAt, type Lang, type T } from './i18n'

type Smile = Schemas['MySmileView']
type Checkup = Schemas['MySmileCheckup']
type Clinic = Schemas['MySmileClinic']

/**
 * Куда ведут кнопки «Моей улыбки» — их делает PatientApp: записаться и открыть запись можно только в клинике,
 * выбранной в боте, поэтому для другой клиники он сначала переключает её (PUT /api/patient/clinic).
 */
export type SmileActions = {
  /** «Назад» Telegram; null — назад некуда (открыли вкладкой) */
  back: (() => void) | null
  /** «Найти стоматолога» — поиск в Mini App; нет — каталог /clinics в браузере */
  find?: () => void
  /** Записаться в эту клинику (current — она уже выбрана) */
  book: (clinicId: number, current: boolean) => Promise<void>
  /** «🔁 Записаться снова» с прошлого визита: та же клиника, врач и услуга — мастер записи сразу с выбора дня */
  again?: (clinicId: number, current: boolean, doctorId?: number, serviceId?: number) => Promise<void>
  /** Открыть запись впереди */
  openBooking: (clinicId: number, id: number, current: boolean) => Promise<void>
  openPlan: (id: number) => void
  /** «🦷 Мои зубы» — когда врачи отмечали зубы или в плане есть зубы */
  teeth?: () => void
  /** «🪥 Чистка зубов» — таймер и серия дней */
  brush?: () => void
  /** «🎁 Карта бонусов» клиники: история и QR для кассы */
  bonus?: (cardId: number) => void
  /** «Записаться на следующий шаг» плана лечения — в клинике плана, с услугой и врачом этапа */
  bookNext?: (plan: Schemas['PlanOffersPatientPlan']) => Promise<void>
  errorText: (e: unknown) => string
}

/** Каталог клиник Tish — если в прежнюю клинику записаться из бота нельзя (её нет в каталоге). */
function openCatalog() {
  openLink(`${window.location.origin}/clinics`)
}

/**
 * «Моя улыбка» (бэклог 2026-11-30, п. 7): записи и визиты во всех клиниках Tish, «Пора на профосмотр» для себя и
 * семьи и напоминание ботом по согласию. Всё — с сервера по Telegram пациента: экран ничего не хранит и не
 * считает сам (срок осмотра — тоже сервер).
 */
export function SmileScreen({ t, lang, actions }: { t: T; lang: Lang; actions: SmileActions }) {
  const client = useQueryClient()
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const plans = useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
  // «🎁 Бонусы» клиник (п. 11, V288): только клиники, где они включены и остаток больше нуля; не загрузилось — блока нет
  const bonuses = useQuery({ queryKey: ['patient-bonuses'], queryFn: () => unwrap(api.GET('/api/patient/bonuses')) })
  const remind = useMutation<unknown, ApiError, boolean>({
    mutationFn: (enabled) => unwrap(api.PUT('/api/patient/smile/reminders', { body: { enabled } })),
    onSuccess: (_r, enabled) => {
      haptic('success')
      client.setQueryData<Smile>(['patient-smile'], (old) => (old ? { ...old, reminders: enabled } : old))
    },
    onError: () => haptic('error'),
  })
  const go = useMutation<void, unknown, () => Promise<void>>({ mutationFn: (action) => action(), onError: () => haptic('error') })
  const d = smile.data
  const empty = d && !d.clinics?.length && !d.checkups?.length
  // Чипы клиник — только когда клиник больше одной; «Все» — ничего не скрывает. Планы без понятной клиники видны только на «Все»
  const [only, setOnly] = useState<number | null>(null)
  const clinicList = d?.clinics ?? []
  const chips = clinicList.length > 1
  const clinicOfPlan = (p: Schemas['PlanOffersPatientPlan']) => p.progress?.clinicId ?? clinicList.find((c) => c.name === p.clinicName)?.clinicId
  const inScope = (clinicId?: number) => only == null || clinicId === only
  const shownClinics = clinicList.filter((c) => inScope(c.clinicId))
  const shownCheckups = (d?.checkups ?? []).filter((c) => inScope(c.clinicId))
  const shownPlans = (plans.data ?? []).filter((p) => only == null || clinicOfPlan(p) === only)
  return (
    <section className="screen smile">
      <BackButton onBack={actions.back} />
      <div className="hero">
        <span className="smile-mark" aria-hidden="true">😁</span>
        <div>
          <h1>{t('smileTitle')}</h1>
          <p>{t('smileSub')}</p>
        </div>
      </div>
      {smile.isPending && <Loading text={t('loading')} offlineText={t('offlineWait')} />}
      {smile.error && <p className="error" role="alert">{actions.errorText(smile.error)}</p>}
      {actions.teeth && (
        <CareEntry icon="🦷" title={t('teethOpen')} hint={t('teethOpenHint')} onClick={actions.teeth} />
      )}
      {go.error != null && <p className="error" role="alert">{actions.errorText(go.error)}</p>}
      {empty && (
        <EmptyState title={t('smileEmpty')} action={<button type="button" className="btn primary" onClick={actions.find ?? openCatalog}>{t('smileFind')}</button>}>
          {t('smileEmptyHint')}
        </EmptyState>
      )}
      {empty && <FindMyVisits t={t} />}
      {actions.brush && <BrushEntry t={t} onClick={actions.brush} />}
      {chips && (
        <div className="clinic-chips" role="group" aria-label={t('smileClinics')}>
          <button type="button" className={`chip${only == null ? ' on' : ''}`} aria-pressed={only == null} onClick={() => setOnly(null)}>{t('chipAll')}</button>
          {clinicList.map((c) => (
            <button key={c.clinicId} type="button" className={`chip${only === c.clinicId ? ' on' : ''}`} aria-pressed={only === c.clinicId}
              onClick={() => setOnly(c.clinicId)}>{c.name}</button>
          ))}
        </div>
      )}
      {shownPlans.filter(showsProgress).map((p) => (
        <PlanProgress key={p.id} plan={p} t={t} busy={go.isPending} onOpen={() => actions.openPlan(p.id)}
          onBook={actions.bookNext ? () => go.mutate(() => actions.bookNext!(p)) : undefined} />
      ))}
      {d && shownCheckups.length > 0 && (
        <>
          <h2>{t('smileCheckups')}</h2>
          <ul className="smile-list">
            {shownCheckups.map((c, i) => (
              <li key={i}><CheckupCard c={c} t={t} lang={lang} busy={go.isPending}
                onBook={() => (c.canBook ? go.mutate(() => actions.book(c.clinicId, c.current)) : (actions.find ?? openCatalog)())} /></li>
            ))}
          </ul>
          <div className="deposit-card smile-remind">
            <label className="consent">
              <input type="checkbox" checked={d.reminders} disabled={remind.isPending} onChange={(e) => remind.mutate(e.target.checked)} />
              {' '}<span><strong>{t('smileRemind')}</strong><br /><span className="hint">{t('smileRemindHint')}</span></span>
            </label>
            <span className={d.reminders ? 'status tone-ok' : 'hint'} role="status">{d.reminders ? t('smileRemindOn') : t('smileRemindOff')}</span>
            {remind.error && <p className="error" role="alert">{actions.errorText(remind.error)}</p>}
          </div>
        </>
      )}
      {(bonuses.data?.length ?? 0) > 0 && (
        <>
          <h2>{t('smileBonuses')}</h2>
          <ul className="smile-list smile-bonuses">
            {bonuses.data!.map((b) => (
              <li key={`${b.clinicId}-${b.patientName ?? ''}`} className="smile-bonus">
                <strong>{t('smileBonus', { som: somText(b.balanceSom), clinic: b.clinicName ?? '' })}</strong>
                {b.patientName && <span className="hint">👤 {b.patientName}</span>}
                <span className="hint">{t('smileBonusHint', { p: b.spendPercent })}</span>
                {actions.bonus && b.cardId != null && (
                  <button type="button" className="btn small" onClick={() => actions.bonus!(b.cardId)}>{t('bonusOpen')}</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {shownPlans.length > 0 && (
        <>
          <h2>{t('smilePlans')}</h2>
          {shownPlans.map((p) => (
            <button key={p.id} type="button" className="btn" onClick={() => actions.openPlan(p.id)}>
              {t('smilePlan', { clinic: p.clinicName ?? '', date: p.sentAt ? dateYear(lang, dateOf(p.sentAt)) : '' })}{p.forName ? ` · ${p.forName}` : ''}
            </button>
          ))}
        </>
      )}
      {d && shownClinics.length > 0 && (
        <>
          <h2>{t('smileClinics')}</h2>
          {shownClinics.map((c) => <ClinicBlock key={c.clinicId} c={c} t={t} lang={lang} busy={go.isPending}
            onOpen={(id) => go.mutate(() => actions.openBooking(c.clinicId, id, c.current))}
            onAgain={c.canBook && actions.again ? (v) => go.mutate(() => actions.again!(c.clinicId, c.current, v.doctorId ?? undefined,
              v.serviceTypeId ?? undefined)) : undefined} />)}
        </>
      )}
      {d && !empty && <p className="hint smile-only">🔒 {t('smileOnly')}</p>}
    </section>
  )
}

/** «В четверг…» внутри фразы — «Записаны: в четверг…». */
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** Профосмотр одного человека: когда был, когда пора, «Записаться». */
function CheckupCard({ c, t, lang, busy, onBook }: { c: Checkup; t: T; lang: Lang; busy: boolean; onBook: () => void }) {
  const name = c.self ? t('smileYou') : c.name ?? ''
  const month = c.dueOn ? monthTitle(lang, c.dueOn) : ''
  const state = c.state === 'BOOKED' && c.bookedAt ? <span className="status tone-ok">{t('smileBooked', { when: lower(whenAt(lang, c.bookedAt)) })}</span>
    : c.state === 'DUE' ? <span className="status tone-wait">{c.dueOn ? t('smileDueSince', { date: dateYear(lang, c.dueOn) }) : t('smileDue')}</span>
      : c.state === 'LATER' ? <span className="hint">{t('smileLater', { month: lower(month), months: c.months ?? '' })}</span>
        : null
  const canBook = c.state === 'DUE' || c.state === 'NEW'
  return (
    <div className="doctor-card smile-card">
      <span className="doctor-initials" aria-hidden="true">{c.self ? '🙂' : initials(c.name ?? '')}</span>
      <span className="doctor-card-text">
        <strong>{name}</strong>
        <span className="hint">{c.lastVisit ? t('smileLast', { date: dateYear(lang, dateOf(c.lastVisit)), clinic: c.clinicName ?? '' }) : t('smileNever')}</span>
        {state}
        {canBook && (
          <button type="button" className={c.state === 'DUE' ? 'btn primary' : 'btn'} disabled={busy} onClick={onBook}>
            <span aria-hidden="true">📅 </span>{c.canBook ? t('smileBook') : t('smileFind')}
          </button>
        )}
      </span>
    </div>
  )
}

/**
 * Клиника: записи впереди (нажать — открыть) и прошлые визиты с сообщением врача, если он его отправлял; у визита —
 * «🔁 Записаться снова» к тому же врачу на ту же услугу (бэклог 2026-12-14, п. 8), если в клинику можно записаться отсюда.
 */
function ClinicBlock({ c, t, lang, busy, onOpen, onAgain }: {
  c: Clinic; t: T; lang: Lang; busy: boolean; onOpen: (id: number) => void; onAgain?: (v: Schemas['MySmileVisit']) => void
}) {
  return (
    <div className="booking-card smile-clinic">
      <p className="big">🏥 {c.name}{c.current && <small className="hint"> · {t('smileCurrent')}</small>}</p>
      {(c.upcoming?.length ?? 0) > 0 && (
        <>
          <h3>{t('smileUpcoming')}</h3>
          {c.upcoming!.map((u) => (
            <button key={u.id} type="button" className="doctor-card smile-upcoming" disabled={busy} onClick={() => onOpen(u.id)}>
              <span className="doctor-card-text">
                <strong>📅 {whenAt(lang, u.startAt!)}</strong>
                <span className="hint">{u.self ? t('forMe') : u.patientName} · {serviceEmoji(u.serviceName)} {u.serviceName || t('defaultService')} · {u.doctorName}</span>
                <span className={u.status === 'SCHEDULED' ? 'status tone-ok' : 'status tone-wait'}>{u.status === 'SCHEDULED' ? t('scheduled') : t('requested')}</span>
              </span>
              <span className="chevron" aria-hidden="true">›</span>
            </button>
          ))}
        </>
      )}
      {(c.visits?.length ?? 0) > 0 && (
        <>
          <h3>{t('smileHistory')}</h3>
          <ul className="smile-visits">
            {c.visits!.map((v) => (
              <li key={v.id}>
                <span className="num">{dateYear(lang, dateOf(v.startAt!))}</span>
                <span>{serviceEmoji(v.serviceName)} {v.serviceName || t('defaultService')}{v.doctorName ? ` · ${v.doctorName}` : ''}</span>
                {!v.self && <span className="hint">👤 {v.patientName}</span>}
                {v.report && (
                  <details>
                    <summary>{t('smileReport')}</summary>
                    <p className="smile-report">{v.report}</p>
                  </details>
                )}
                {onAgain && v.doctorId != null && (
                  <button type="button" className="btn small smile-again" disabled={busy} onClick={() => onAgain(v)}
                    aria-label={t('smileAgainTo', { name: v.doctorName ?? '' })}>
                    <span aria-hidden="true">🔁 </span>{t('smileAgain')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

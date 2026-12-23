import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { api, logout, unwrap, type Schemas } from '../../api/client'
import { inTelegram, telegram } from '../../lib/telegram'
import { dateOf, formatPhone, somText } from '../../lib/time'
import { ToothGlyph } from '../../medical/ToothGlyph'
import type { ToothState } from '../../medical/toothStates'
import { useReveal } from '../../site/motion'
import { dateYear, initials, normalizeLang, serviceEmoji, whenAt, type Lang } from '../i18n'
import { cabinetText, toothStateText, type CT } from './texts'
import { BonusCard } from '../BonusCard'
import { Documents } from './Documents'
import { Braces } from './Braces'
import { ServiceDialog } from './ServiceDialog'
import { storyOf } from './serviceStory'
import { Extract } from './Extract'
import { Health } from './Health'
import { Warranties } from './Warranties'
import { RateVisit } from './RateVisit'
import { translator } from '../i18n'
import { waLink } from '../../lib/phone'
import './cabinet.css'

type Me = Schemas['BookingViewsMe']
type Smile = Schemas['MySmileView']
type Clinic = Schemas['MySmileClinic']
type Visit = Schemas['MySmileVisit']
type Upcoming = Schemas['MySmileUpcoming']
type Checkup = Schemas['MySmileCheckup']
type Plan = Schemas['PlanOffersPatientPlan']

/** Кто выбран в переключателе семьи: все, «Вы» или имя родственника (как его записала клиника). */
type Person = 'all' | 'self' | string

/** Чьё это: своё (self) или родственника по имени. */
const belongs = (who: Person, self: boolean, name?: string | null) =>
  who === 'all' || (who === 'self' ? self : !self && (name ?? '').trim() === who)

/** Как открыть экраны записи (PatientApp): ?screen=book, ?screen=reschedule, ?screen=plan… */
export type OpenApp = (search: string) => void

/**
 * «Мой кабинет» пациента (ADR 0011 бэкенда, дополнение) — личная страница в стиле сайтов клиник (clinicSite.css: мягкий
 * фон-«сетка», стекло, радиус 24, кнопки-таблетки, появление при прокрутке): ближайшая запись и быстрые действия, где
 * лечился, история визитов с зубами, план лечения, профосмотр, бонусы — для себя и семьи. Данные — те же /api/patient/*, что
 * у Mini App: сервер отдаёт только то, что клиника и так показывает пациенту (без заметок врача и сумм оплат). Цены и итоги —
 * с сервера. Ни имени, ни телефона — в адрес, консоль и хранилище.
 */
export function Cabinet({ me, onOpenApp }: { me: Me; onOpenApp: OpenApp }) {
  const qc = useQueryClient()
  const [lang, setLangState] = useState<Lang>(() => normalizeLang(me.lang || telegram()?.initDataUnsafe?.user?.language_code))
  const t = useMemo(() => cabinetText(lang), [lang])
  const [who, setWho] = useState<Person>('all')
  // Открытая «🎁 Карта бонусов» (история и QR для кассы) — id карточки; null — свёрнута
  const [bonusCard, setBonusCard] = useState<number | null>(null)
  const smile = useQuery({ queryKey: ['patient-smile'], queryFn: () => unwrap(api.GET('/api/patient/smile')) })
  const plans = useQuery({ queryKey: ['patient-plans'], queryFn: () => unwrap(api.GET('/api/patient/plans')) })
  const bonuses = useQuery({ queryKey: ['patient-bonuses'], queryFn: () => unwrap(api.GET('/api/patient/bonuses')) })
  const root = useRef<HTMLDivElement>(null)
  useReveal(root, smile.isSuccess)
  useLightPage()

  const setLang = (next: Lang) => {
    setLangState(next)
    void api.PUT('/api/patient/language', { body: { lang: next } }).catch(() => {})
  }
  // Записаться в другую клинику: сначала выбрать её в боте (как «Моя улыбка»), потом пошаговая запись
  const choose = useMutation({
    mutationFn: (clinicId: number) => unwrap(api.PUT('/api/patient/clinic', { body: { clinicId } })),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['me'] }) },
  })
  const book = async (c?: Clinic) => {
    if (c && !c.current) {
      if (!c.canBook) {
        if (c.code) window.location.assign(`/c/${c.code}`)
        return
      }
      await choose.mutateAsync(c.clinicId)
    }
    onOpenApp('?screen=book')
  }
  const reminders = useMutation({
    mutationFn: (enabled: boolean) => unwrap(api.PUT('/api/patient/smile/reminders', { body: { enabled } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patient-smile'] }),
  })

  const data = smile.data
  const people = useMemo(() => peopleOf(data), [data])
  const clinics = data?.clinics ?? []
  const upcoming = clinics.flatMap((c) => (c.upcoming ?? []).filter((u) => belongs(who, u.self, u.patientName)).map((u) => ({ u, c })))
    .sort((a, b) => (a.u.startAt ?? '').localeCompare(b.u.startAt ?? ''))
  const visits = clinics.flatMap((c) => (c.visits ?? []).filter((v) => belongs(who, v.self, v.patientName)).map((v) => ({ v, c })))
    .sort((a, b) => (b.v.startAt ?? '').localeCompare(a.v.startAt ?? ''))
  const visited = clinics.filter((c) => (c.visits ?? []).some((v) => belongs(who, v.self, v.patientName)))
  const checkups = (data?.checkups ?? []).filter((c) => belongs(who, c.self, c.name))
  const myPlans = (plans.data ?? []).filter((p) => who === 'all' || (who === 'self' ? !p.forName : p.forName === who))
  const myBonuses = (bonuses.data ?? []).filter((b) => belongs(who, !b.patientName, b.patientName))
  const teeth = new Set(visits.flatMap(({ v }) => (v.teeth ?? []).map((x) => x.number))).size
  const bonusTotal = myBonuses.reduce((sum, b) => sum + b.balanceSom, 0)
  const first = (me.fullName ?? '').trim().split(/\s+/)[0] ?? ''
  const current = clinics.find((c) => c.current)
  const contact = {
    phones: me.clinic?.phones?.length ? me.clinic.phones : current?.phones ?? [],
    whatsapp: me.clinic?.whatsappPhone ?? current?.whatsappPhone,
    telegram: me.clinic?.supportTelegram ?? current?.telegram,
  }

  return (
    <div className="cab" ref={root} lang={lang}>
      <div className="cab-bg" aria-hidden="true"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
      <header className="cab-header">
        <div className="cab-wrap cab-header-row">
          {/* Из кабинета — назад в приложение (запись, поиск врача): внизу вкладок здесь нет */}
          <button type="button" className="cab-back" onClick={() => onOpenApp('')}><span aria-hidden="true">‹</span> {t('toApp')}</button>
          <span className="cab-brand"><span className="cab-logo" aria-hidden="true">T</span><span className="cab-brand-text">{t('title')}</span></span>
          <div className="cab-lang" role="group" aria-label="Тил / Язык">
            {(['ru', 'ky'] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l === 'ru' ? 'Рус' : 'Кыр'}</button>
            ))}
          </div>
        </div>
      </header>

      <main className="cab-wrap cab-main">
        <section className="cab-hero cs-reveal" aria-labelledby="cab-hello">
          <p className="cab-eyebrow">{t('eyebrow')}</p>
          <h1 id="cab-hello">{first ? t('hello', { name: first }) : t('helloAnon')}</h1>
          <p className="cab-lead">{t('lead')}</p>
          {people.length > 1 && (
            <div className="cab-people" role="tablist" aria-label={t('family')}>
              {(['all', 'self', ...people.filter((p) => p !== 'self')] as Person[]).map((p) => (
                <button key={p} type="button" role="tab" aria-selected={who === p} onClick={() => setWho(p)}>
                  {p !== 'all' && <span className="cab-face" aria-hidden="true">{p === 'self' ? initials(me.fullName ?? '') || '★' : initials(p)}</span>}
                  {p === 'all' ? t('everyone') : p === 'self' ? t('me') : p.split(/\s+/)[0]}
                </button>
              ))}
            </div>
          )}
          <div className="cab-hero-grid">
            <NextCard t={t} lang={lang} next={upcoming[0]} more={upcoming.length - 1} loading={smile.isPending}
              onMove={() => onOpenApp('?screen=reschedule')} onOpen={() => onOpenApp('')} onBook={() => void book(upcoming[0]?.c ?? current)} />
            <nav className="cab-quick" aria-label={t('quick')}>
              <Quick icon="📅" label={t('bookAgain')} onClick={() => void book(visited[0] ?? current)} />
              <Quick icon="🔎" label={t('findDoctor')} onClick={() => onOpenApp('?screen=find')} />
              {contact.whatsapp && <Quick icon="💬" label={t('whatsapp')} href={waLink(contact.whatsapp)} tone="wa" />}
              {contact.telegram && <Quick icon="✈️" label={t('telegram')} href={`https://t.me/${contact.telegram}`} />}
              {contact.phones[0] && <Quick icon="📞" label={t('call')} hint={formatPhone(contact.phones[0])} href={`tel:+${contact.phones[0]}`} />}
            </nav>
          </div>
          {smile.isSuccess && (
            <ul className="cab-facts">
              <li><b>{visits.length}</b><span>{t('factVisits', { n: visits.length })}</span></li>
              <li><b>{visited.length}</b><span>{t('factClinics', { n: visited.length })}</span></li>
              <li><b>{teeth}</b><span>{t('factTeeth', { n: teeth })}</span></li>
              <li><b>{somText(bonusTotal)}</b><span>{t('factBonus')}</span></li>
            </ul>
          )}
        </section>

        {smile.isError && <p className="cab-glass cab-note" role="alert">{t('loadError')}</p>}

        {visited.length > 0 && (
          <Band id="clinics" eyebrow={t('clinicsEyebrow')} title={t('clinicsTitle')}>
            <div className="cab-cards">
              {visited.map((c) => <ClinicCard key={c.clinicId} c={c} t={t} lang={lang} who={who} onBook={() => void book(c)} />)}
            </div>
          </Band>
        )}

        {smile.isSuccess && (
          <Band id="history" eyebrow={t('historyEyebrow')} title={t('historyTitle')}>
            {visits.length ? <Timeline items={visits} t={t} lang={lang} showWho={who === 'all' && people.length > 1} />
              : <p className="cab-glass cab-note">{t('historyEmpty')}</p>}
          </Band>
        )}

        {myPlans.length > 0 && (
          <Band id="plan" eyebrow={t('planEyebrow')} title={t('planTitle')}>
            <div className="cab-plans">{myPlans.map((p) => <PlanCard key={p.id} p={p} t={t} lang={lang} onOpen={() => onOpenApp('?screen=plan')} />)}</div>
          </Band>
        )}

        {smile.isSuccess && (
          <Band id="teeth" eyebrow={t('teethEyebrow')} title={t('teethTitle')}>
            <div className="cab-cards">
              <article className="cab-glass cab-card">
                <span className="cab-card-icon" aria-hidden="true">🦷</span>
                <h3>{t('teethCard')}</h3>
                <p className="cab-muted">{t('teethCardHint')}</p>
                <button type="button" className="cab-btn small primary" onClick={() => onOpenApp('?screen=teeth')}>{t('teethCardBtn')}</button>
              </article>
              <article className="cab-glass cab-card">
                <span className="cab-card-icon" aria-hidden="true">🪥</span>
                <h3>{t('brushCard')}</h3>
                <p className="cab-muted">{t('brushCardHint')}</p>
                <button type="button" className="cab-btn small" onClick={() => onOpenApp('?screen=brush')}>{t('brushCardBtn')}</button>
              </article>
            </div>
          </Band>
        )}

        {(checkups.length > 0 || myBonuses.length > 0) && (
          <Band id="care" eyebrow={t('careEyebrow')} title={t('careTitle')}>
            <div className="cab-cards">
              {checkups.map((c) => <CheckupCard key={(c.name ?? 'self') + c.clinicId} c={c} t={t} lang={lang} onBook={() => void book(clinics.find((x) => x.clinicId === c.clinicId))} />)}
              {myBonuses.map((b) => (
                <article key={`${b.clinicId}-${b.patientName ?? ''}`} className="cab-glass cab-card cab-bonus">
                  <span className="cab-card-icon" aria-hidden="true">🎁</span>
                  <h3>{somText(b.balanceSom)}</h3>
                  <p className="cab-muted">{t('bonusAt', { clinic: b.clinicName ?? '' })}{b.patientName ? ` · ${b.patientName}` : ''}</p>
                  {b.spendPercent > 0 && <p className="cab-small">{t('bonusSpend', { p: b.spendPercent })}</p>}
                  {b.cardId != null && (
                    <button type="button" className="cab-link" aria-expanded={bonusCard === b.cardId}
                      onClick={() => setBonusCard(bonusCard === b.cardId ? null : b.cardId)}>{translator(lang)('bonusOpen')}</button>
                  )}
                </article>
              ))}
            </div>
            {bonusCard != null && myBonuses.some((b) => b.cardId === bonusCard) && (
              <div className="cab-glass cab-bonus-card"><BonusCard cardId={bonusCard} lang={lang} /></div>
            )}
            {data && (
              <label className="cab-toggle cab-glass">
                <input type="checkbox" checked={data.reminders} disabled={reminders.isPending} onChange={(e) => reminders.mutate(e.target.checked)} />
                <span><b>{t('remindTitle')}</b><span className="cab-muted">{t('remindHint')}</span></span>
              </label>
            )}
          </Band>
        )}

        <Health t={t} lang={lang} />
        <Braces t={t} lang={lang} />
        <Warranties t={t} lang={lang} />
        <Documents t={t} lang={lang} />
        <Extract t={t} lang={lang} />

        <footer className="cab-footer">
          <p>{t('privacy')}</p>
          {me.patientLogin && (
            <button type="button" className="cab-link" onClick={() => void logout().finally(() => window.location.assign('/me'))}>{t('logout')}</button>
          )}
          <LogoutEverywhere t={t} web={!!me.patientLogin} />
          {/* Удаление данных (App Store 5.1.1(v), Google Play): медкарту хранит клиника — страница объясняет, куда обратиться */}
          <a className="cab-link" href={`/account-delete?lang=${lang}#patient`} target="_blank" rel="noopener">{t('deleteData')}</a>
        </footer>
      </main>
    </div>
  )
}

/**
 * «Выйти везде»: сервер гасит все пациентские сессии этого Telegram — сайт и приложение Tish (ADR 0011, дополнение 2). Тот
 * же выход, что кнопка под сообщением бота «Кабинет открыт в браузере…». В браузере после него — страница входа /me; в
 * Telegram Mini App сам Telegram не выходит — только «Готово».
 */
function LogoutEverywhere({ t, web }: { t: CT; web: boolean }) {
  const out = useMutation({
    mutationFn: () => unwrap(api.POST('/api/patient/logout-all')),
    onSuccess: () => { if (web) window.location.assign('/me') },
  })
  return (
    <div className="cab-exit">
      <button type="button" className="cab-btn small" disabled={out.isPending || out.isSuccess}
        onClick={() => { if (window.confirm(t('logoutAllConfirm'))) out.mutate() }}>🚪 {t('logoutAll')}</button>
      <p className="cab-small" role="status">{out.isSuccess ? t('logoutAllDone') : out.isError ? t('logoutAllError') : t('logoutAllHint')}</p>
    </div>
  )
}

/** Знак клиники вместо логотипа: «Стоматология «Ак Тиш»» → «АТ» (название в кавычках, иначе всё; только буквы). */
function monogram(name?: string | null): string {
  const quoted = /[«"“]([^»"”]+)[»"”]/.exec(name ?? '')?.[1] ?? name ?? ''
  return initials(quoted.replace(/[^\p{L}\s]/gu, ' '))
}

/** Люди в данных: «Вы» и родственники (по имени, как в «Моих записях»). */
function peopleOf(data?: Smile): string[] {
  if (!data) return []
  const names = new Set<string>()
  let self = false
  for (const c of data.clinics ?? []) {
    for (const x of [...(c.upcoming ?? []), ...(c.visits ?? [])]) {
      if (x.self) self = true
      else if (x.patientName) names.add(x.patientName.trim())
    }
  }
  for (const c of data.checkups ?? []) {
    if (c.self) self = true
    else if (c.name) names.add(c.name.trim())
  }
  return [...(self ? ['self'] : []), ...[...names].sort()]
}

/** Страница кабинета — всегда светлая (как страницы сайта): тёмная тема Telegram её не перекрашивает. */
function useLightPage() {
  useEffect(() => {
    const html = document.documentElement
    const before = html.dataset.theme
    html.dataset.theme = 'light'
    document.body.classList.add('cab-body')
    return () => {
      if (before === undefined) delete html.dataset.theme
      else html.dataset.theme = before
      document.body.classList.remove('cab-body')
    }
  }, [])
}

function Band({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section className="cab-band cs-reveal" id={id} aria-labelledby={`cab-${id}`}>
      <p className="cab-eyebrow">{eyebrow}</p>
      <h2 id={`cab-${id}`}>{title}</h2>
      {children}
    </section>
  )
}

function Quick({ icon, label, hint, href, onClick, tone }: { icon: string; label: string; hint?: string; href?: string; onClick?: () => void; tone?: 'wa' }) {
  const inner = <><span className="cab-quick-icon" aria-hidden="true">{icon}</span><span className="cab-quick-text">{label}{hint && <small>{hint}</small>}</span></>
  return href
    ? <a className="cab-quick-item" data-tone={tone} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" onClick={inTelegram(href)}>{inner}</a>
    : <button type="button" className="cab-quick-item" onClick={onClick}>{inner}</button>
}

function NextCard({ t, lang, next, more, loading, onMove, onOpen, onBook }: {
  t: CT; lang: Lang; next?: { u: Upcoming; c: Clinic }; more: number; loading: boolean; onMove: () => void; onOpen: () => void; onBook: () => void
}) {
  if (loading) return <section className="cab-glass cab-next cab-next-loading" aria-busy="true"><p className="cab-muted">{t('loading')}</p></section>
  if (!next) {
    return (
      <section className="cab-glass cab-next" aria-label={t('nextNone')}>
        <p className="cab-chip">{t('nextLabel')}</p>
        <h2>{t('nextNone')}</h2>
        <p className="cab-muted">{t('nextNoneHint')}</p>
        <div className="cab-actions"><button type="button" className="cab-btn primary" onClick={onBook}>{t('book')}</button></div>
      </section>
    )
  }
  const { u, c } = next
  return (
    <section className="cab-glass cab-next" aria-label={t('nextLabel')}>
      <p className="cab-chip" data-status={u.status}>{u.status === 'REQUESTED' ? t('requested') : t('nextLabel')}</p>
      <h2>{u.startAt ? whenAt(lang, u.startAt) : ''}</h2>
      <dl className="cab-next-facts">
        {u.doctorName && <div><dt>{t('doctor')}</dt><dd>{u.doctorName}</dd></div>}
        {u.serviceName && <div><dt>{t('service')}</dt><dd>{serviceEmoji(u.serviceName)} {u.serviceName}</dd></div>}
        <div><dt>{t('clinic')}</dt><dd>{c.name}{c.address ? <small>{c.address}</small> : null}</dd></div>
        {!u.self && u.patientName && <div><dt>{t('forWhom')}</dt><dd>{u.patientName}</dd></div>}
      </dl>
      <div className="cab-actions">
        {c.current ? (
          <>
            <button type="button" className="cab-btn primary" onClick={onMove}>{t('move')}</button>
            <button type="button" className="cab-btn" onClick={onOpen}>{t('moveOrCancel')}</button>
          </>
        ) : c.phones?.[0] && <a className="cab-btn" href={`tel:+${c.phones[0]}`} onClick={inTelegram(`tel:+${c.phones[0]}`)}>{t('callClinic')}</a>}
      </div>
      {more > 0 && <p className="cab-small">{t('moreUpcoming', { n: more })}</p>}
    </section>
  )
}

function ClinicCard({ c, t, lang, who, onBook }: { c: Clinic; t: CT; lang: Lang; who: Person; onBook: () => void }) {
  const mine = (c.visits ?? []).filter((v) => belongs(who, v.self, v.patientName))
  const last = mine[0]?.startAt
  return (
    <article className="cab-glass cab-card cab-clinic">
      <div className="cab-clinic-head">
        <span className="cab-monogram" aria-hidden="true">{monogram(c.name) || '🦷'}</span>
        <div>
          <h3>{c.name}</h3>
          {c.address && <p className="cab-muted">{c.address}</p>}
        </div>
      </div>
      <ul className="cab-clinic-facts">
        <li><b>{mine.length}</b> {t('visitsWord', { n: mine.length })}</li>
        {last && <li>{t('lastVisit')} <b>{dateYear(lang, dateOf(last))}</b></li>}
      </ul>
      <div className="cab-actions">
        {(c.current || c.canBook) && <button type="button" className="cab-btn small primary" onClick={onBook}>{t('book')}</button>}
        {c.code && <a className="cab-btn small" href={`/c/${c.code}`}>{t('clinicSite')}</a>}
        {c.whatsappPhone && <a className="cab-btn small" data-tone="wa" href={waLink(c.whatsappPhone)} target="_blank" rel="noopener noreferrer"
          onClick={inTelegram(waLink(c.whatsappPhone))}>WhatsApp</a>}
      </div>
    </article>
  )
}

function Timeline({ items, t, lang, showWho }: { items: { v: Visit; c: Clinic }[]; t: CT; lang: Lang; showWho: boolean }) {
  const years = new Map<string, { v: Visit; c: Clinic }[]>()
  for (const item of items) {
    const year = item.v.startAt ? dateOf(item.v.startAt).slice(0, 4) : ''
    years.set(year, [...(years.get(year) ?? []), item])
  }
  return (
    <div className="cab-timeline">
      {[...years].map(([year, list]) => (
        <section key={year} className="cab-year" aria-label={year}>
          <h3 className="cab-year-title">{year}</h3>
          <ol>
            {list.map(({ v, c }) => <VisitItem key={v.id} v={v} c={c} t={t} lang={lang} showWho={showWho} />)}
          </ol>
        </section>
      ))}
    </div>
  )
}

function VisitItem({ v, c, t, lang, showWho }: { v: Visit; c: Clinic; t: CT; lang: Lang; showWho: boolean }) {
  const [open, setOpen] = useState(false)
  const [story3d, setStory3d] = useState(false)
  const story = storyOf(v.serviceName)
  const teeth = v.teeth ?? []
  return (
    <li className="cab-visit">
      <span className="cab-dot" aria-hidden="true" />
      <article className="cab-glass cab-visit-card">
        <header>
          <time dateTime={v.startAt}>{v.startAt ? dateYear(lang, dateOf(v.startAt)) : ''}</time>
          {showWho && <span className="cab-who">{v.self ? t('me') : v.patientName}</span>}
        </header>
        <h4>{serviceEmoji(v.serviceName ?? '')} {v.serviceName || t('visit')}</h4>
        <p className="cab-muted">{[v.doctorName, c.name].filter(Boolean).join(' · ')}</p>
        {teeth.length > 0 && (
          <ul className="cab-teeth" aria-label={t('teeth')}>
            {teeth.map((x) => (
              <li key={x.number} title={`${x.number} — ${toothStateText(lang, x.state)}`}>
                <ToothGlyph number={x.number} state={(x.state ?? 'HEALTHY') as ToothState} className="cab-tooth" />
                <span><b>{x.number}</b>{toothStateText(lang, x.state)}</span>
              </li>
            ))}
          </ul>
        )}
        {story && (
          <button type="button" className="cab-link" onClick={() => setStory3d(true)}>🦷 {t('story3d')}</button>
        )}
        {story && story3d && <ServiceDialog story={story} t={t} onClose={() => setStory3d(false)} />}
        {v.report && (
          <div className="cab-report">
            <button type="button" className="cab-link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              💡 {open ? t('tipsHide') : t('tips')}
            </button>
            {open && <p className="cab-report-text">{v.report}</p>}
          </div>
        )}
        {v.canRate && <RateVisit id={v.id} t={t} />}
      </article>
    </li>
  )
}

function PlanCard({ p, t, lang, onOpen }: { p: Plan; t: CT; lang: Lang; onOpen: () => void }) {
  const stages = p.stages ?? []
  return (
    <article className="cab-glass cab-plan">
      <header className="cab-plan-head">
        <div>
          <h3>{p.clinicName}</h3>
          <p className="cab-muted">{[p.doctorName, p.sentAt && t('planSent', { date: dateYear(lang, dateOf(p.sentAt)) })].filter(Boolean).join(' · ')}</p>
          {p.forName && <p className="cab-small">{t('forWhom')}: {p.forName}</p>}
        </div>
        <p className="cab-plan-total"><small>{t('planTotal')}</small><b>{somText(p.totalSom)}</b>
          {p.discountSom ? <small className="cab-save">{t('planDiscount', { sum: somText(p.discountSom) })}</small> : null}</p>
      </header>
      <ol className="cab-stages">
        {stages.map((s) => (
          <li key={s.stage} className="cab-stage">
            <span className="cab-stage-n" aria-hidden="true">{s.stage}</span>
            <div className="cab-stage-body">
              <p className="cab-stage-title"><b>{t('stage', { n: s.stage })}</b><span>{somText(s.totalSom)}</span></p>
              <ul>
                {(s.items ?? []).map((i, k) => (
                  <li key={k}>{i.tooth ? <span className="cab-tooth-n">{i.tooth}</span> : null}{i.title}</li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
      <div className="cab-plan-foot">
        <p className="cab-chip" data-state={p.agreedAt ? 'agreed' : 'new'}>
          {p.agreedAt ? t('planAgreed', { date: dateYear(lang, dateOf(p.agreedAt)) }) : t('planNew')}
        </p>
        {p.validUntil && <p className="cab-small">{t('planValid', { date: dateYear(lang, p.validUntil) })}</p>}
        <button type="button" className="cab-btn small primary" onClick={onOpen}>{p.agreedAt ? t('planOpen') : t('planAgree')}</button>
      </div>
    </article>
  )
}

function CheckupCard({ c, t, lang, onBook }: { c: Checkup; t: CT; lang: Lang; onBook: () => void }) {
  const state = c.state ?? 'NEW'
  const text = state === 'BOOKED' ? t('checkBooked', { when: c.bookedAt ? whenAt(lang, c.bookedAt) : '' })
    : state === 'DUE' ? t('checkDue') : state === 'LATER' && c.dueOn ? t('checkLater', { date: dateYear(lang, c.dueOn) }) : t('checkNew')
  return (
    <article className="cab-glass cab-card cab-checkup" data-state={state}>
      <span className="cab-card-icon" aria-hidden="true">{state === 'DUE' ? '🦷' : state === 'BOOKED' ? '✅' : '🗓'}</span>
      <h3>{c.self ? t('checkMe') : c.name}</h3>
      <p>{text}</p>
      <p className="cab-small">{c.clinicName}{c.months ? ` · ${t('checkEvery', { n: c.months })}` : ''}</p>
      {state !== 'BOOKED' && (c.canBook || c.current) && <button type="button" className="cab-btn small primary" onClick={onBook}>{t('book')}</button>}
    </article>
  )
}

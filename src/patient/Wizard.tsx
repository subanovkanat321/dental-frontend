import { useEffect, useRef, useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { groupLabel, groupServices, type ServiceGroup } from '../clinic/services'
import { LineIcon, type LineIconName } from '../layout/LineIcon'
import { Loading } from '../layout/Loading'
import { DoctorArt } from '../lib/DoctorArt'
import { servicesOfDoctor } from '../lib/doctorServices'
import { LOGO_TOOTH } from '../lib/logo'
import { collapseVariants } from '../lib/serviceVariants'
import { BackButton } from '../lib/MainButton'
import { textMatches } from '../lib/search'
import { addDays, slotInstant, timeOf, todayIn } from '../lib/time'
import { dayLong, dayShort, monthTitle, priceText, weekdaysShort, type WebLang as Lang, type T } from './i18n'
import { SlotGrid } from './SlotPicker'
import { aboutParts, hoursShort, minutesOf } from './slots'
import { REASON_MARK, serviceMark } from './marks'
import { visitReasons, type Audience, type Reason, type ReasonKey } from './reasons'
import { ServiceMark } from './ServiceMark'

type Slots = Schemas['BookingViewsSlots']
type ShortDay = Schemas['BookingServiceShortDay']

/** Услуга в мастере: и из /api/patient/me (ServiceTypeView), и из /web/booking (без active и recallMonths). */
export type WizardService = Schemas['ServiceTypeView'] | Schemas['WebBookingServiceService']
/** Врач в мастере: и из /api/patient/me (DoctorView), и из /web/booking. */
export type WizardDoctor = { id?: number; fullName?: string | null; about?: string | null; photoUrl?: string | null; artGender?: string | null }

export type Step = 'reason' | 'service' | 'doctor' | 'date' | 'time' | 'contacts'

/** «Любой свободный врач»: время — у всех, кто делает услугу; врача на это время назначит сервер. */
export const ANY = 'any'
type DoctorPick = number | typeof ANY

/** Что выбрано к шагу «Контакты». doctorId null — «любой свободный врач». */
export type Chosen = {
  service: WizardService; doctorId: number | null; doctor?: WizardDoctor; date: string; time: string; startAt: string
  /** чип причины визита, если услугу выбрал он («Болит зуб») */
  reason?: ReasonKey
}

/** Шаг «Контакты» рисует хозяин мастера (бот и сайт спрашивают разное); мастер его не размонтирует. */
export type ContactsArgs = {
  /** null — пока выбрано не всё (пациент вернулся «Изменить») */
  chosen: Chosen | null
  /** шаг «Контакты» на экране — только тогда своя кнопка «Записаться» внизу */
  active: boolean
  /** сервер ответил «время заняли» (409): к шагу «Время» со свежей сеткой */
  onTaken: () => void
}

/**
 * «Нет удобного времени? Подберите мне» (V289 бэкенда): что уже выбрано — хозяин мастера рисует форму заявки (день, часть
 * дня, контакты) и отправляет её. Это не запись: время подберёт клиника.
 */
export type AskArgs = {
  service: WizardService
  /** null — к любому врачу */
  doctorId: number | null
  doctor?: WizardDoctor
  /** день, который смотрел пациент; null — ещё не выбирал */
  date: string | null
  /** заявка ушла — мастер возвращается к первому шагу */
  onDone: () => void
}

type Loaded<V> = { ok: true; value: V } | { ok: false; error: unknown }

/** Ответ на ключ (врач, услуга, день…): пока ответа на этот ключ нет — 'loading', старый не показываем. */
function useLoad<V>(key: string | null, load: () => Promise<V>): Loaded<V> | 'loading' | null {
  const [state, setState] = useState<{ key: string; value: Loaded<V> } | null>(null)
  useEffect(() => {
    if (!key) return
    let cancelled = false
    load().then((value) => { if (!cancelled) setState({ key, value: { ok: true, value } }) },
      (error: unknown) => { if (!cancelled) setState({ key, value: { ok: false, error } }) })
    return () => { cancelled = true }
    // key собран из всего, от чего зависит ответ, — по нему и перезапрос
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (!key) return null
  return state?.key === key ? state.value : 'loading'
}

/** Услуг столько и больше — над списком поиск. */
const SEARCH_FROM = 8

/**
 * Пошаговая запись (как у хороших онлайн-записей): Услуга → Врач → Дата → Время → Контакты.
 * Сверху — шаги, «‹ Назад» (и «Назад» Telegram) на каждом шаге; с второго шага — «Ваша запись» с
 * «Изменить» у каждой строки. Услуга одна — шага услуги нет; врач для услуги один — нет шага врача.
 * Смена выбора сбрасывает только зависимое: другая услуга или врач — время (длительность и сетка
 * другие), врач, который эту услугу не делает, — и врача; день — время.
 * Общий для записи в Telegram (PatientApp) и на сайте без Telegram (site/WebBooking): разные у них
 * только запросы и шаг «Контакты».
 */
export function BookingWizard({ t, lang, services, doctors, doctorServices, length, initialDoctor, initialService, initial, initialGroup, loadFreeDays, loadSlots,
  noneSoon, errorText, intro, outro, onExit, contacts, askTime, loadShortDays, onStep, audience }: {
  t: T; lang: Lang; services: WizardService[]; doctors: WizardDoctor[]; doctorServices?: Schemas['DoctorServicesView'][] | null
  /** сколько дней в календаре (daysAhead и сегодня) */
  length: number
  /** «Записаться снова» к этому врачу (?doctor=ID) */
  initialDoctor?: number | null
  /** Услуга уже известна — «Записаться на следующий этап» плана лечения: шаг «Услуга» пропускаем (если она есть в записи) */
  initialService?: number | null
  /**
   * Уже выбранные услуга, врач и время — «Свободно сегодня» в каталоге (/c/<код>?service=&doctor=&at=#book): мастер
   * сразу на шаге «Контакты». Чего-то нет (услугу убрали, врач её не делает) — с начала; время заняли — к шагу
   * «Время» с подсказкой.
   */
  initial?: { serviceId: number; doctorId: number; date: string; time: string } | null
  /**
   * Раздел прайса со страницы услуги сайта клиники (/c/<код>/u/<раздел>, ?group=IMPLANTS): шага «Причина визита» нет, в
   * шаге «Услуга» раскрыт этот раздел; услуга в разделе одна — уже выбрана. Нет таких услуг — запись как обычно.
   */
  initialGroup?: ServiceGroup | null
  loadFreeDays: (doctorId: number | null, serviceTypeId: number) => Promise<string[]>
  loadSlots: (date: string, doctorId: number | null, serviceTypeId: number) => Promise<Slots>
  /** «В ближайшие дни свободного времени нет. Позвоните…» */
  noneSoon: string
  errorText: (e: unknown) => string
  /** над первым шагом (шапка клиники) и под ним (адрес, новости) */
  intro?: ReactNode
  outro?: ReactNode
  /** «Назад» с первого шага; null — некуда */
  onExit?: (() => void) | null
  contacts: (args: ContactsArgs) => ReactNode
  /** «Подберите мне время» — форма заявки; нет — кнопки нет */
  askTime?: ((args: AskArgs) => ReactNode) | null
  /** короткие дни врача — «9–14» под датой; нет — без пометки */
  loadShortDays?: ((doctorId: number | null, serviceTypeId: number) => Promise<ShortDay[]>) | null
  /**
   * Шаг сменился — что прокрутить. Нет — страницу наверх (мастер на весь экран). Форма внутри страницы (первый экран сайта
   * клиники) — своя прокрутка к началу формы, а не к началу страницы; при открытии не зовётся.
   */
  onStep?: (() => void) | null
  /** профиль клиники (V310 бэкенда): детская — детские причины визита, взрослая — без «Ребёнку» */
  audience?: Audience | null
}) {
  const links = doctorServices ?? undefined
  const variants = collapseVariants(services)
  // Схлопнутая строка («Лечение каналов (1…4)» → одна) подходит врачу, если он делает любой из её вариантов
  const doesService = (d: WizardDoctor, s: WizardService) => {
    const done = servicesOfDoctor(services, links, d.id)
    return variants.variantsOf(s.id).some((v) => done.some((x) => x.id === v.id))
  }
  // Услуга, которую не делает ни один врач, — не показываем: записаться на неё нельзя
  const offered = variants.list.filter((s) => doctors.some((d) => doesService(d, s)))
  // Услуга по id: схлопнутая строка — но если ссылка (или «Записаться снова») называет конкретный вариант, остаётся он
  const byId = (id: number | null | undefined) => {
    const row = offered.find((x) => variants.variantsOf(x.id).some((v) => v.id === id))
    return row ? variants.variantsOf(row.id).find((v) => v.id === id) ?? row : undefined
  }
  // Готовый выбор годится, только если такая услуга есть и этот врач её делает
  const preset = (() => {
    if (!initial) return null
    const s = byId(initial.serviceId)
    const d = doctors.find((x) => x.id === initial.doctorId)
    return s && d && doesService(d, s) ? { service: s, ...initial } : null
  })()
  // Услуги раздела со страницы услуги (initialGroup) — решаем один раз при открытии
  const [inGroup] = useState(() => (initialGroup && !preset ? offered.filter((s) => (s.group ?? 'OTHER') === initialGroup) : []))
  const [service, setService] = useState<WizardService | null>(() => preset?.service ?? byId(initialService)
    ?? (inGroup.length === 1 ? inGroup[0]! : null))
  const [doctor, setDoctor] = useState<DoctorPick | null>(() => (preset ? preset.doctorId
    : doctors.some((d) => d.id === initialDoctor) ? initialDoctor! : null))
  const [date, setDate] = useState(() => preset?.date ?? '')
  const [time, setTime] = useState(() => preset?.time ?? '')
  // Готовое время ещё не сверено с сеткой: сверим, когда она придёт
  const [checkPreset, setCheckPreset] = useState(Boolean(preset))
  const [step, setStep] = useState<Step | null>(null)
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  // «Причина визита» — первый шаг, только если запись открыта «с нуля»: пришли с готовой услугой, врачом или временем
  // (?service=&doctor=&at=, «Свободно сегодня», профиль врача, «Записаться снова») — этот контекст не теряем, шага нет.
  // Решаем один раз при открытии: шаг не появляется и не исчезает посреди записи
  const [reasons] = useState(() => {
    const all = visitReasons(offered, audience ?? 'MIXED')
    const fromScratch = !preset && !inGroup.length && !doctors.some((d) => d.id === initialDoctor) && !byId(initialService)
      && offered.length > 1
    return fromScratch && all.length >= 2 ? all : []
  })
  const [reason, setReason] = useState<ReasonKey | 'other' | null>(null)
  const reasonOn = reasons.length > 0
  const [asking, setAsking] = useState(false)

  // Ни услуг, ни врачей для них — записаться не на что: «позвоните в клинику»
  const empty = !offered.length
  const svc = service ?? (offered.length === 1 ? offered[0]! : null)
  const eligible = svc ? doctors.filter((d) => doesService(d, svc)) : doctors
  const doc: DoctorPick | null = eligible.length === 1 ? eligible[0]!.id!
    : doctor === ANY || eligible.some((d) => d.id === doctor) ? doctor : null
  const doctorId = doc === ANY ? null : doc
  const steps = (['reason', 'service', 'doctor', 'date', 'time', 'contacts'] as Step[])
    .filter((s) => (s === 'reason' ? reasonOn
      // Чип причины сам выбрал услугу — шага «Услуга» нет; «Другое — все услуги» — есть
      : s === 'service' ? offered.length > 1 && (!reasonOn || reason === 'other')
        : s === 'doctor' ? eligible.length > 1 : true))
  const missing: Step = reasonOn && !reason ? 'reason' : !svc ? 'service' : doc == null ? 'doctor' : !date ? 'date' : !time ? 'time' : 'contacts'
  // Шаг — выбранный «Назад» или «Изменить», но не дальше первого невыбранного
  const current: Step = step && steps.includes(step) && steps.indexOf(step) <= steps.indexOf(missing) ? step : missing
  const index = steps.indexOf(current)

  const firstStep = useRef(true)
  useEffect(() => {
    const first = firstStep.current
    firstStep.current = false
    if (onStep) {
      if (!first) onStep()
      return
    }
    try {
      window.scrollTo({ top: 0 })
    } catch {
      // jsdom и старые браузеры
    }
  }, [current, onStep])

  const freeKey = svc && doc != null ? `${svc.id}|${doc}|${reload}` : null
  const free = useLoad(freeKey, () => loadFreeDays(doctorId, svc!.id))
  const slotsKey = svc && doc != null && date ? `${svc.id}|${doc}|${date}|${reload}` : null
  const slots = useLoad(slotsKey, () => loadSlots(date, doctorId, svc!.id))
  const freeDays = free && free !== 'loading' && free.ok ? free.value : null
  const shortKey = loadShortDays && svc && doc != null ? `${svc.id}|${doc}|${reload}` : null
  const short = useLoad(shortKey, () => loadShortDays!(doctorId, svc!.id))
  // Не пришло — просто без пометок: календарь от этого не зависит
  const hours = new Map((short && short !== 'loading' && short.ok ? short.value : []).map((d) => [d.date, hoursShort(d)]))

  // Готовое время заняли, пока пациент открывал ссылку, — к шагу «Время» со свежей сеткой этого дня. Сверяем один раз,
  // когда пришла сетка, прямо при отрисовке (как «состояние из прошлой отрисовки» в документации React), без эффекта
  if (checkPreset && slots && slots !== 'loading') {
    setCheckPreset(false)
    if (slots.ok && !(slots.value.starts ?? []).some((s) => timeOf(s) === time)) {
      setTime('')
      setStep('time')
      setNotice(t('taken'))
    }
  }

  const go = (next: Step | null) => {
    setStep(next)
    setNotice('')
  }
  const back = index > 0 ? () => go(steps[index - 1]!) : onExit ?? null

  const pickService = (s: WizardService) => {
    if (s.id !== svc?.id) {
      setService(s)
      setTime('')
      if (typeof doctor === 'number' && !doctors.some((d) => d.id === doctor && doesService(d, s))) setDoctor(null)
    }
    go(null)
  }
  const pickReason = (r: Reason<WizardService> | 'other') => {
    if (r === 'other') {
      setReason('other')
      if (service) {
        setService(null)
        setTime('')
      }
      go(null)
      return
    }
    setReason(r.key)
    pickService(r.service)
  }
  const pickDoctor = (d: DoctorPick) => {
    if (d !== doc) {
      setDoctor(d)
      setTime('')
    }
    go(null)
  }
  const pickDate = (d: string) => {
    if (d !== date) {
      setDate(d)
      setTime('')
    }
    go(null)
  }
  const pickTime = (tm: string) => {
    setTime(tm)
    go(null)
  }
  const onTaken = () => {
    setTime('')
    setReload((n) => n + 1)
    setStep('time')
    setNotice(t('taken'))
  }

  const chosenDoctor = typeof doc === 'number' ? doctors.find((d) => d.id === doc) : undefined
  const chosen: Chosen | null = svc && doc != null && date && time
    ? { service: svc, doctorId, doctor: chosenDoctor, date, time, startAt: slotInstant(date, minutesOf(time)),
      reason: reason && reason !== 'other' ? reason : undefined }
    : null
  const label: Record<Step, string> = {
    reason: t('wizStepReason'), service: t('wizStepService'), doctor: t('wizStepDoctor'), date: t('wizStepDate'), time: t('wizStepTime'), contacts: t('wizStepContacts'),
  }
  const title: Record<Step, string> = {
    reason: t('wizReasonTitle'), service: t('wizServiceTitle'), doctor: t('wizDoctorTitle'), date: t('wizDateTitle'), time: t('wizTimeTitle'), contacts: t('wizContactsTitle'),
  }

  if (asking && askTime && svc && doc != null) {
    return (
      <section className="screen wizard">
        <BackButton history onBack={() => setAsking(false)} />
        <div className="wiz-steps-top"><button type="button" className="link wiz-back" onClick={() => setAsking(false)}>{t('back')}</button><span /></div>
        <h2 className="wiz-title">{t('askTitle')}</h2>
        <p className="hint">{t('askSub')}</p>
        <Summary t={t} lang={lang} steps={[]} reason={reason && reason !== 'other' ? reason : null} svc={svc} doc={doc} doctor={chosenDoctor}
          date="" time="" onChange={() => setAsking(false)} />
        {askTime({ service: svc, doctorId, doctor: chosenDoctor, date: date || null, onDone: () => {
          setAsking(false)
          setTime('')
          setDate('')
          setStep(steps[0] ?? null)
        } })}
      </section>
    )
  }

  const askButton = askTime && svc && doc != null
    ? <button type="button" className="btn wiz-ask" onClick={() => setAsking(true)}><LineIcon name="clock" size={18} />{t('askButton')}</button>
    : null

  if (empty) {
    return (
      <section className="screen wizard">
        <BackButton onBack={onExit ?? null} />
        {intro}
        <p className="hint" role="status">{t('unavailable')}</p>
        {outro}
      </section>
    )
  }

  return (
    <section className="screen wizard">
      <BackButton history={index > 0} onBack={back} />
      {index === 0 && intro}
      <nav className="wiz-steps" aria-label={t('wizStep', { n: index + 1, total: steps.length })}>
        <div className="wiz-steps-top">
          {back ? <button type="button" className="link wiz-back" onClick={back}>{t('back')}</button> : <span />}
          <span className="wiz-count">{t('wizStep', { n: index + 1, total: steps.length })}</span>
        </div>
        <ol className="wiz-progress">
          {steps.map((s, i) => (
            <li key={s} className={i < index ? 'done' : i === index ? 'current' : undefined} aria-current={i === index ? 'step' : undefined}>
              <span className="wiz-bar" aria-hidden="true" />
              <span className="wiz-label">{label[s]}</span>
            </li>
          ))}
        </ol>
      </nav>
      <h2 className="wiz-title">{title[current]}</h2>

      {index > 0 && (
        <Summary t={t} lang={lang} steps={steps} reason={reason && reason !== 'other' ? reason : null} svc={svc} doc={doc} doctor={chosenDoctor} date={date} time={time}
          onChange={(s) => go(s)} />
      )}

      {current === 'reason' && <ReasonStep t={t} lang={lang} reasons={reasons} chosen={reason} onPick={pickReason} />}
      {current === 'service' && (
        <ServiceStep t={t} lang={lang} services={offered} chosen={svc} query={query} onQuery={setQuery} onPick={pickService}
          openFirst={inGroup.length ? initialGroup : null} />
      )}
      {current === 'doctor' && <DoctorStep t={t} doctors={eligible} chosen={doc} onPick={pickDoctor} />}
      {current === 'date' && (
        free === 'loading' || !free ? <Loading text={t('loading')} offlineText={t('offlineWait')} />
          : !free.ok ? <p className="error" role="alert">{errorText(free.error)}</p>
            : !free.value.length ? <><p className="hint" role="status">{noneSoon}</p>{askButton}</>
              : <><Calendar t={t} lang={lang} length={length} free={free.value} hours={hours} chosen={date} onPick={pickDate} />{askButton}</>
      )}
      {current === 'time' && (
        <div className="wiz-time">
          <DayNav t={t} lang={lang} date={date} freeDays={freeDays} hours={hours.get(date)} onPick={pickDate} />
          {notice && <p className="error" role="alert">{notice}</p>}
          {slots === 'loading' || !slots ? <Loading text={t('loading')} offlineText={t('offlineWait')} />
            : !slots.ok ? <p className="error" role="alert">{errorText(slots.error)}</p>
              : <SlotGrid key={date} t={t} lang={lang} slots={slots.value} chosen={time} onPick={pickTime}
                empty={slots.value.dayOff ? t('otherDay') : slots.value.workingDay ? t('noFree') : t('dayOff')} />}
          {/* День без свободного времени — одним нажатием к ближайшему свободному, а не листать */}
          {slots && slots !== 'loading' && slots.ok && !slots.value.starts?.length && freeDays?.some((d) => d !== date) && (
            <button type="button" className="btn" onClick={() => pickDate(freeDays.find((d) => d > date) ?? freeDays[0]!)}>{t('nearestFree')}</button>
          )}
          {/* Ни одно время не подошло (или у врача в этот день нет окон) — заявка «подберите время», а не тупик */}
          {slots && slots !== 'loading' && askButton}
        </div>
      )}
      <div className="wiz-contacts" hidden={current !== 'contacts'}>
        {contacts({ chosen, active: current === 'contacts', onTaken })}
      </div>
      {index === 0 && outro}
    </section>
  )
}

/** «Айгерим Садыкова» → «Айгерим С.» — коротко в плашке-итоге. */
function doctorShort(name: string): string {
  const [first, second] = name.trim().split(/\s+/)
  return second ? `${first} ${second.charAt(0)}.` : first ?? ''
}

/**
 * Плашка-итог прямо над «Записаться»: что выбрано и как подтвердят — «Болит зуб · пт 5 дек, 15:30 · Айгерим С. —
 * подтвердим в Telegram». Пациент видит всё одной строкой, не листая к «Вашей записи» наверху.
 *
 * @param via как клиника подтвердит: telegram — бот (Mini App), call — звонком (сайт без Telegram), whatsapp — сообщением в WhatsApp
 * (пришёл по ссылке из чата WhatsApp клиники)
 */
export function BookingPlate({ t, lang, chosen, via }: { t: T; lang: Lang; chosen: Chosen; via: 'telegram' | 'call' | 'whatsapp' }) {
  const what = chosen.reason ? t(`reason_${chosen.reason}`) : chosen.service.name
  const who = chosen.doctorId == null ? t('anyDoctorShort') : doctorShort(chosen.doctor?.fullName ?? '')
  return (
    <p className="book-plate" role="note">
      <strong>{[what, `${dayShort(lang, chosen.date)}, ${chosen.time}`, who].filter(Boolean).join(' · ')}</strong>
      {' — '}{t(via === 'telegram' ? 'plateTg' : via === 'whatsapp' ? 'plateWa' : 'plateWeb')}
    </p>
  )
}

/** «Ваша запись»: услуга, врач, дата, время — у каждой строки «Изменить» (кроме того, что выбрано само). */
function Summary({ t, lang, steps, reason, svc, doc, doctor, date, time, onChange }: {
  t: T; lang: Lang; steps: Step[]; reason: ReasonKey | null; svc: WizardService | null; doc: DoctorPick | null; doctor?: WizardDoctor
  date: string; time: string; onChange: (s: Step) => void
}) {
  const row = (step: Step, icon: LineIconName, what: string, value: ReactNode, extra?: ReactNode) => (
    <div className="wiz-row" key={step}>
      <span className="wiz-row-icon" aria-hidden="true"><LineIcon name={icon} size={20} /></span>
      <div className="wiz-row-text"><span className="wiz-row-label">{what}</span><span className="wiz-row-value">{value}</span>{extra}</div>
      {(steps.includes(step) || (step === 'service' && steps.includes('reason'))) && (
        // Услугу выбрал чип причины — «Изменить» ведёт к причине (там же «Другое — все услуги»)
        <button type="button" className="link wiz-change" aria-label={t('wizChangeWhat', { what: what.toLowerCase() })}
          onClick={() => onChange(steps.includes(step) ? step : 'reason')}>{t('wizChange')}</button>
      )}
    </div>
  )
  const price = svc ? priceText(lang, svc.priceSom) : null
  return (
    <section className="wiz-summary" aria-label={t('wizSummary')}>
      <h3>{t('wizSummary')}</h3>
      {svc && row('service', (reason ? REASON_MARK[reason] : serviceMark(svc.name)).icon, reason ? t(`reason_${reason}`) : t('wizStepService'), svc.name,
        <span className="wiz-row-meta num">{[price, svc.durationMinutes ? `${svc.durationMinutes} ${t('min')}` : ''].filter(Boolean).join(' · ')}</span>)}
      {doc != null && row('doctor', 'user', t('wizStepDoctor'), doc === ANY ? t('anyDoctorShort') : doctor?.fullName ?? '')}
      {date && row('date', 'calendar', t('wizStepDate'), dayLong(lang, date))}
      {time && row('time', 'clock', t('wizStepTime'), <span className="num">{time}</span>)}
    </section>
  )
}

/**
 * «Что вас беспокоит?» — чипы человеческими словами; под каждым — какая услуга будет выбрана (и цена «от»), чтобы не
 * было сюрприза. Последним — «Другое — все услуги»: полный прайс по разделам.
 */
function ReasonStep({ t, lang, reasons, chosen, onPick }: {
  t: T; lang: Lang; reasons: Reason<WizardService>[]; chosen: ReasonKey | 'other' | null; onPick: (r: Reason<WizardService> | 'other') => void
}) {
  return (
    <div className="wiz-list wiz-reasons">
      {reasons.map((r) => {
        const price = priceText(lang, r.service.priceSom)
        return (
          <button key={r.key} type="button" className="wiz-card reason" aria-pressed={chosen === r.key} onClick={() => onPick(r)}>
            <ServiceMark mark={REASON_MARK[r.key]} />
            <span className="wiz-card-text">
              <strong>{t(`reason_${r.key}`)}</strong>
              <span className="hint">{[r.service.name, price].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="chevron" aria-hidden="true">›</span>
          </button>
        )
      })}
      <button type="button" className="wiz-card reason other" aria-pressed={chosen === 'other'} onClick={() => onPick('other')}>
        <ServiceMark mark={REASON_MARK.other} />
        <span className="wiz-card-text"><strong>{t('reason_other')}</strong></span>
        <span className="chevron" aria-hidden="true">›</span>
      </button>
    </div>
  )
}

/** Услуг всего столько или меньше — без разделов, одним списком: раскрывать нечего. */
export const FLAT_UP_TO = 6

/** Раздел «Осмотр и консультация» (EXAM, V169 бэкенда) — с него начинать, если не знаете, что выбрать. */
const isExam = (s: WizardService) => s.group === 'EXAM'

/**
 * Цена для пациента: 0 — «бесплатно» (как на странице врача, site/doctorPrice.ts), иначе «от 2 500 сом»; цены нет — null.
 */
function priceHint(t: T, lang: Lang, som?: number | null): string | null {
  return som === 0 ? t('priceFree') : priceText(lang, som)
}

/** Самая низкая известная цена раздела — подсказка «от 2 500 сом» у свёрнутого раздела; ни одной цены нет — null. */
function minPrice(items: WizardService[]): number | null {
  const prices = items.map((s) => s.priceSom).filter((p): p is number => p != null)
  return prices.length ? Math.min(...prices) : null
}

/**
 * Услуги, крупными строками: значок, название, длительность, цена. Немного услуг (≤ {@link FLAT_UP_TO}) — одним списком;
 * больше — по разделам (V169): раздел из одной услуги — сразу эта услуга (раскрывать нечего), остальные свёрнуты, с ценой
 * «от» самой дешёвой. «Осмотр и консультация» — первым и выделен: «Не знаете, что выбрать? Начните с осмотра». Много — поиск
 * по всем услугам.
 */
function ServiceStep({ t, lang, services, chosen, query, onQuery, onPick, openFirst }: {
  t: T; lang: Lang; services: WizardService[]; chosen: WizardService | null; query: string; onQuery: (q: string) => void
  onPick: (s: WizardService) => void
  /** раздел, раскрытый сразу (пришли со страницы услуги) */
  openFirst?: string | null
}) {
  // Раскрыт раздел выбранной услуги (вернулись по «Изменить») или со страницы услуги, иначе — ни один
  const [openGroup, setOpenGroup] = useState<string | null>(() => (chosen ? (chosen.group ?? 'OTHER') : openFirst ?? null))
  if (!services.length) return <p className="hint">{t('unavailable')}</p>
  const shown = services.filter((s) => textMatches(s.name, query))
  const groups = groupServices(shown)
  // Осмотр выделяем, только если есть из чего выбирать, кроме него
  const examTip = services.some(isExam) && services.some((s) => !isExam(s))
  const card = (s: WizardService, withGroup = false) => {
    const price = priceHint(t, lang, s.priceSom)
    return (
      <button key={s.id} type="button" className="wiz-card service" aria-pressed={chosen?.id === s.id} onClick={() => onPick(s)}>
        <ServiceMark mark={serviceMark(s.name)} />
        <span className="wiz-card-text">
          <strong>{s.name}</strong>
          {(withGroup || s.durationMinutes) ? (
            <span className="hint wiz-card-meta">
              {withGroup && <span className="wiz-card-group">{groupLabel(s.group, lang)}</span>}
              {s.durationMinutes ? <span className="num">{s.durationMinutes} {t('min')}</span> : null}
            </span>
          ) : null}
        </span>
        {price && <span className="price num">{price}</span>}
      </button>
    )
  }
  // Выделенный осмотр: подсказка над ним, рамка цветом действия
  const exam = (key: string, node: ReactNode) => (
    <div key={key} className="wiz-exam">
      <p className="wiz-exam-tip">{t('examTip')}</p>
      {node}
    </div>
  )
  const flat = () => {
    const ordered = [...shown.filter(isExam), ...shown.filter((s) => !isExam(s))]
    const examItems = examTip ? ordered.filter(isExam) : []
    return (
      <>
        {examItems.length > 0 && exam('exam', <>{examItems.map((s) => card(s))}</>)}
        {ordered.filter((s) => !examItems.includes(s)).map((s) => card(s))}
      </>
    )
  }
  const body = query.trim()
    // Поиск: найденное — по разделам, раскрыто (раздел один — просто список)
    ? groups.length > 1 ? groups.map(({ group, items }) => (
      <div key={group} className="wiz-group" role="group" aria-label={groupLabel(group, lang)}>
        <h3>{groupLabel(group, lang)}</h3>
        {items.map((s) => card(s))}
      </div>
    )) : shown.map((s) => card(s))
    : services.length <= FLAT_UP_TO || groups.length <= 1 ? flat()
      // Разделы: из одной услуги — сразу услуга с названием раздела; остальные свёрнуты (число услуг и цена «от»)
      : groups.map(({ group, items }) => {
        const node = items.length === 1 ? card(items[0]!, true)
          : <ServiceFold key={group} label={groupLabel(group, lang)} count={items.length} price={priceHint(t, lang, minPrice(items))}
            open={openGroup === group} onToggle={() => setOpenGroup(openGroup === group ? null : group)}>{items.map((s) => card(s))}</ServiceFold>
        return group === 'EXAM' && examTip ? exam(group, node) : node
      })
  return (
    <div className="wiz-list">
      {services.length >= SEARCH_FROM && (
        <input type="search" className="wiz-search" aria-label={t('serviceSearch')} placeholder={t('serviceSearch')}
          value={query} onChange={(e) => onQuery(e.target.value)} />
      )}
      {!shown.length && (
        <div className="empty-filter">
          <p className="hint">{t('serviceNone')}</p>
          <button type="button" className="btn" onClick={() => onQuery('')}>{t('serviceAll')}</button>
        </div>
      )}
      {body}
    </div>
  )
}

/** Раздел услуг: заголовок-кнопка «Терапия · от 2 500 сом · 5 ›», раскрыт — услуги под ним. */
function ServiceFold({ label, count, price, open, onToggle, children }: {
  label: string; count: number; price: string | null; open: boolean; onToggle: () => void; children: ReactNode
}) {
  return (
    <div className={`wiz-fold${open ? ' open' : ''}`} role="group" aria-label={label}>
      <button type="button" className="wiz-fold-head" aria-expanded={open} onClick={onToggle}>
        <span className="wiz-fold-title">
          <strong>{label}</strong>
          {price && <span className="hint wiz-fold-price num">{price}</span>}
        </span>
        <span className="hint num">{count} <span className="chevron" aria-hidden="true">{open ? '▾' : '›'}</span></span>
      </button>
      {open && <div className="wiz-fold-body">{children}</div>}
    </div>
  )
}

/** Врачи карточками: фото, специальность, о себе; первым — «Любой свободный врач». */
function DoctorStep({ t, doctors, chosen, onPick }: { t: T; doctors: WizardDoctor[]; chosen: DoctorPick | null; onPick: (d: DoctorPick) => void }) {
  if (!doctors.length) return <p className="hint">{t('unavailable')}</p>
  return (
    <div className="wiz-list">
      <button type="button" className="wiz-card doctor any" aria-pressed={chosen === ANY} onClick={() => onPick(ANY)}>
        <span className="wiz-avatar" aria-hidden="true"><img src={LOGO_TOOTH} alt="" width={27} height={38} /></span>
        <span className="wiz-card-text"><strong>{t('anyDoctor')}</strong><span className="hint">{t('anyDoctorSub')}</span></span>
        <span className="chevron" aria-hidden="true">›</span>
      </button>
      {doctors.map((d) => {
        const { specialty, rest } = aboutParts(d.about)
        return (
          <button key={d.id} type="button" className="wiz-card doctor" aria-pressed={chosen === d.id} onClick={() => onPick(d.id!)}>
            {d.photoUrl ? <img className="wiz-avatar" src={d.photoUrl} alt="" width={56} height={56} />
              : <span className="wiz-avatar wiz-avatar-art" aria-hidden="true"><DoctorArt doc={d} /></span>}
            <span className="wiz-card-text">
              <strong>{d.fullName}</strong>
              {specialty && <span className="wiz-specialty">{specialty}</span>}
              {rest && <span className="hint wiz-about">{rest}</span>}
            </span>
            <span className="chevron" aria-hidden="true">›</span>
          </button>
        )
      })}
    </div>
  )
}

/** День недели с понедельника: 0 — пн … 6 — вс. */
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7

/**
 * Календарь на столько дней, на сколько можно записаться: по месяцам, неделя с понедельника; дни без
 * свободного времени приглушены и не нажимаются. Сверху — «Ближайшее свободное» одним нажатием.
 */
function Calendar({ t, lang, length, free, hours, chosen, onPick }: {
  t: T; lang: Lang; length: number; free: string[]; hours: Map<string, string>; chosen: string; onPick: (d: string) => void
}) {
  const today = todayIn()
  const tomorrow = addDays(today, 1)
  const days = Array.from({ length }, (_, i) => addDays(today, i))
  const months: string[][] = []
  for (const d of days) {
    const last = months[months.length - 1]
    if (last && last[0]!.slice(0, 7) === d.slice(0, 7)) last.push(d)
    else months.push([d])
  }
  const freeSet = new Set(free)
  return (
    <div className="wiz-calendar">
      <button type="button" className="btn wiz-nearest" onClick={() => onPick(free[0]!)}>
        {t('nearestDay', { day: lang === 'ru' ? dayLong(lang, free[0]!).toLowerCase() : dayLong(lang, free[0]!) })}
      </button>
      {months.map((month) => (
        <div key={month[0]} className="cal-month" role="group" aria-label={monthTitle(lang, month[0]!)}>
          <h3>{monthTitle(lang, month[0]!)}</h3>
          <div className="cal-grid">
            {weekdaysShort(lang).map((w) => <span key={w} className="cal-weekday" aria-hidden="true">{w}</span>)}
            {Array.from({ length: weekday(month[0]!) }, (_, i) => <span key={`pad${i}`} />)}
            {month.map((d) => {
              const open = freeSet.has(d)
              // Под числом: «Сегодня» / «Завтра», а в короткий день врача — его часы «9–14»
              const near = d === today ? t('today') : d === tomorrow ? t('tomorrow') : ''
              const short = open ? hours.get(d) : undefined
              const sub = short ?? near
              return (
                <button key={d} type="button" className={`cal-day${d === today ? ' today' : ''}${sub ? ' with-sub' : ''}`} disabled={!open}
                  aria-pressed={d === chosen}
                  aria-label={open ? [dayLong(lang, d), short ? t('shortDay', { hours: short }) : ''].filter(Boolean).join(', ') : `${dayLong(lang, d)} — ${t('dayFull')}`}
                  onClick={() => onPick(d)}>
                  <span className="cal-num">{Number(d.slice(8))}</span>
                  {sub && <span className={short ? 'cal-sub cal-hours num' : 'cal-sub'} aria-hidden="true">{sub}</span>}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Над сеткой времени: выбранный день и стрелки к соседним свободным дням. */
function DayNav({ t, lang, date, freeDays, hours, onPick }: {
  t: T; lang: Lang; date: string; freeDays: string[] | null; hours?: string; onPick: (d: string) => void
}) {
  const today = todayIn()
  const near = date === today ? t('today') : date === addDays(today, 1) ? t('tomorrow') : ''
  const prev = freeDays ? [...freeDays].reverse().find((d) => d < date) : undefined
  const next = freeDays?.find((d) => d > date)
  return (
    <div className="day-nav">
      <button type="button" className="day-nav-arrow" aria-label={t('prevDay')} disabled={!prev} onClick={() => prev && onPick(prev)}>‹</button>
      <strong className="day-nav-title">{near && `${near}, `}{near ? dayLong(lang, date).toLowerCase() : dayLong(lang, date)}
        {hours && <span className="hint day-nav-hours num"> · {t('shortDay', { hours })}</span>}</strong>
      <button type="button" className="day-nav-arrow" aria-label={t('nextDay')} disabled={!next} onClick={() => next && onPick(next)}>›</button>
    </div>
  )
}

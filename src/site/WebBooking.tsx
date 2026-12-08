import { useCallback, useEffect, useRef, useState } from 'react'

import type { Schemas } from '../api/client'
import { PhoneInput } from '../clinic/PhoneInput'
import type { ServiceGroup } from '../clinic/services'
import { phoneFromInput } from '../clinic/phone'
import { ContactLinks } from '../lib/ContactLinks'
import { waLink } from '../lib/phone'
import { translator, whenAt, type WebLang as Lang, type T } from '../patient/i18n'
import { DoctorArt } from '../lib/DoctorArt'
import { stripLength } from '../patient/slots'
import { BookingPlate, BookingWizard, type ContactsArgs } from '../patient/Wizard'
import { CommentField } from '../patient/TimeAsk'
import '../patient/patient.css'
import { doctorFromUrl, groupFromUrl, presetFromUrl } from './bookingPreset'
import { channelSlug, getJson, postJson, referralCode, waTokenFromUrl, withChannel, type SiteProblem, type WebBooked, type WebBookingInfo } from './web'
import { Loading } from '../layout/Loading'
import { TimeRequestSent, WebTimeRequest, type TimeRequested } from './TimeRequest'
import { TelegramPerks } from './TelegramPerks'
import { TISH_BOT } from '../lib/brand'

type Slots = Schemas['BookingViewsSlots']
type WaPass = Schemas['WebBookingControllerWaPass']


/** Номер из ссылки WhatsApp: маска для показа (сам номер страница не получает) и секрет для заявки. */
type WaNumber = { token: string; phone: string }

/** Адрес открытого API записи с кодом клиники (/c/<код>); кода нет — клиника №1, как у страницы клиники. */
function url(path: string, code: string | null, params: Record<string, string | number> = {}): string {
  const query = new URLSearchParams(Object.entries({ ...(code ? { code } : {}), ...params }).map(([k, v]) => [k, String(v)]))
  const q = query.toString()
  return q ? `${path}?${q}` : path
}


/** «Позвоните в клинику: …» на языке страницы. */
function callText(t: T, phones?: string[] | null): string {
  return phones?.length ? t('callClinic', { phone: phones.map((p) => `+${p}`).join(', ') }) : t('contactClinic')
}

/**
 * Запись на сайте без Telegram (/c/<код>#book) — для тех, у кого Telegram нет (часто пожилые):
 * тот же пошаговый мастер, что в Telegram (услуга → врач или «любой свободный» → дата → время), и
 * имя, телефон, согласие → «Записаться». Заявку клиника подтверждает звонком.
 */
export default function WebBooking({ code, lang, onClose, embedded = false, group, doctor, pickKey, service, onBooked, lockDoctor = null }: {
  code: string | null; lang: Lang; onClose?: (() => void) | null
  /**
   * Запись только к этому врачу — со страницы врача /c/<код>/d/<id>#book («Моя ссылка для записи»): шага «Врач» нет, других
   * врачей не видно, услуги и время — только его; врач сверху с фото. Заявка уходит с onlyDoctorId — сервер проверит то же.
   */
  lockDoctor?: number | null
  /** услуга заранее (страница записи для чужого сайта, ?service=<id>): шаг «Услуга» пропускаем, если она есть в записи */
  service?: number | null
  /** заявка или «подберите время» отправлены — без данных пациента (виджет на сайте клиники сообщает сайту «записались») */
  onBooked?: (() => void) | null
  /** врач, выбранный на странице (лицо в «команде» первого экрана), — важнее ?doctor= адреса */
  doctor?: number | null
  /** новый выбор врача на странице — мастер записи начинается заново (без нового запроса /web/booking) */
  pickKey?: number
  /** раздел прайса — форма на странице услуги (/c/<код>/u/<раздел>); нет — из ?group= адреса */
  group?: ServiceGroup | null
  /** форма внутри страницы клиники (первый экран): без «Закрыть» и своей шапки, прокрутка — к началу формы */
  embedded?: boolean
}) {
  const t = translator(lang)
  const box = useRef<HTMLDivElement>(null)
  // Форма в первом экране: новый шаг — начало формы на экране, если она уехала вверх (телефон)
  const toForm = useCallback(() => {
    const el = box.current
    if (!el || typeof el.getBoundingClientRect !== 'function') return
    if (el.getBoundingClientRect().top < 0) el.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [])
  const done = useCallback(() => {
    if (embedded) toForm()
    else window.scrollTo?.({ top: 0 })
  }, [embedded, toForm])
  const [info, setInfo] = useState<WebBookingInfo | null | 'error'>(null)
  const [booked, setBooked] = useState<WebBooked | null>(null)
  const [asked, setAsked] = useState<TimeRequested | null>(null)
  const [preset] = useState(() => presetFromUrl())
  // «Записаться к врачу» со страницы врача: /c/<код>?doctor=<id>#book — врач уже выбран
  const [initialDoctor] = useState(() => doctorFromUrl())
  const [initialGroup] = useState(() => group ?? groupFromUrl())
  // Пришёл по ссылке из WhatsApp: номер уже подтверждён — показываем маску, телефон не спрашиваем. Устарела — обычная форма
  const [waToken] = useState(() => waTokenFromUrl())
  const [wa, setWa] = useState<WaNumber | 'expired' | null>(null)
  const [bookedViaWa, setBookedViaWa] = useState(false)

  useEffect(() => {
    const ref = referralCode()
    void getJson<WebBookingInfo>(url('/web/booking', code, ref ? { ref } : {})).then(({ data }) => setInfo(data ?? 'error'))
  }, [code])

  useEffect(() => {
    if (!waToken) return
    void getJson<WaPass>(url('/web/booking/wa', code, { token: waToken }))
      .then(({ data }) => setWa(data ? { token: waToken, phone: data.phone } : 'expired'))
  }, [code, waToken])

  if (info === null || (waToken && wa === null)) return <Loading className="site-message" text={t('loading')} />
  if (info === 'error') return <p className="site-message">{t('noConnection')}</p>

  const back = onClose ? <button type="button" className="link web-book-back" onClick={onClose}>{t(lockDoctor != null ? 'lockedClose' : 'webClose')}</button> : null
  if (!info.available) {
    return (
      <section className="web-book" aria-label={t('webTitle')}>
        {back}
        <p role="status">{info.unavailable === 'setting-up' ? t('settingUp') : t('webOff')} {callText(t, info.phones)}</p>
        <div className="site-actions"><ContactLinks className={null} phones={info.phones} whatsapp={info.whatsapp} waText={t('webWaAsk')}
          texts={{ call: t('call'), whatsapp: t('writeWhatsapp') }} /></div>
      </section>
    )
  }

  if (asked) {
    return <div className="web-book-done" ref={box}><TimeRequestSent t={t} lang={lang} sent={asked} />{back}</div>
  }

  if (booked) {
    return (
      <section className="web-book" aria-label={t('webSentTitle')} ref={box}>
        <div className="success-head">
          <span className="success-mark" aria-hidden="true">✓</span>
          <h2>{t('webSentTitle')}</h2>
          <p role="status">{t(bookedViaWa ? 'waSentText' : 'webSentText')}</p>
        </div>
        <dl className="web-book-summary">
          <dt>{t('webWhen')}</dt><dd>{whenAt(lang, booked.startAt)}</dd>
          <dt>{t('doctor')}</dt><dd>{booked.doctorName}</dd>
          <dt>{t('service')}</dt><dd>{booked.serviceName}</dd>
          {booked.address && <><dt>{t('webAddress')}</dt><dd>{booked.address}{booked.mapUrl && <> · <a href={booked.mapUrl} target="_blank" rel="noopener noreferrer">2ГИС</a></>}</dd></>}
        </dl>
        {booked.whatsapp && <p className="hint">{t('webWaSendHint')}</p>}
        <div className="site-actions"><ContactLinks className={null} phones={booked.phones} whatsapp={booked.whatsapp}
          waText={t('webWaText', { when: whenAt(lang, booked.startAt), doctor: booked.doctorName, service: booked.serviceName })}
          texts={{ call: t('call'), whatsapp: t('webWaSend') }} /></div>
        {/* Записался без Telegram — что даст бот и кнопка в бота этой клиники (TelegramPerks) */}
        <TelegramPerks lang={lang} href={withChannel(booked.telegramUrl, channelSlug()) ?? TISH_BOT} />
        {back}
      </section>
    )
  }

  // Ссылка врача: в мастере только он. Нет его среди врачей записи (не принимает онлайн, нет услуг) — честно сказать и дать связь
  const locked = lockDoctor == null ? null : info.doctors.find((d) => d.id === lockDoctor) ?? null
  if (lockDoctor != null && !locked) {
    return (
      <section className="web-book" aria-label={t('webTitle')}>
        {back}
        <p role="status">{t('lockedOff')} {callText(t, info.phones)}</p>
        <div className="site-actions"><ContactLinks className={null} phones={info.phones} whatsapp={info.whatsapp} waText={t('webWaAsk')}
          texts={{ call: t('call'), whatsapp: t('writeWhatsapp') }} /></div>
      </section>
    )
  }
  const doctors = locked ? [locked] : info.doctors
  const query = (doctorId: number | null, params: Record<string, string | number>) => (doctorId == null ? params : { ...params, doctorId })
  const loadSlots = async (date: string, doctorId: number | null, serviceTypeId: number) => {
    const { data } = await getJson<Slots>(url('/web/booking/slots', code, query(doctorId, { date, serviceTypeId })))
    if (!data) throw new Error('slots')
    return data
  }
  const loadFreeDays = async (doctorId: number | null, serviceTypeId: number) => {
    const { data } = await getJson<string[]>(url('/web/booking/free-days', code, query(doctorId, { serviceTypeId })))
    if (!data) throw new Error('free-days')
    return data
  }

  return (
    <div className="web-book" aria-label={t('webTitle')} role="region" ref={box}>
      {back}
      {locked && <LockedDoctor t={t} doctor={locked} />}
      <BookingWizard key={pickKey ?? 0} t={t} lang={lang} services={info.services} doctors={doctors} doctorServices={info.doctorServices}
        audience={info.audience} length={stripLength(info.daysAhead)} initial={preset} initialDoctor={locked?.id ?? doctor ?? initialDoctor} initialService={service ?? null} initialGroup={initialGroup} loadFreeDays={loadFreeDays} loadSlots={loadSlots}
        noneSoon={`${t('noFreeSoon')} ${callText(t, info.phones)}`} errorText={() => t('noConnection')}
        onStep={embedded ? toForm : null}
        intro={<div>{!embedded && <><h2>{t('webTitle')}</h2><p className="hint">{t(locked ? 'lockedSub' : 'webSub')}</p></>}
          {(lang === 'ky' ? info.referralBonusKy ?? info.referralBonus : info.referralBonus) && (
            <p className="notice tone-ok" role="note">{t('webReferral', { bonus: (lang === 'ky' ? info.referralBonusKy ?? info.referralBonus : info.referralBonus) ?? '' })}</p>
          )}
          {/* WhatsApp клиники подключён через Tish: «Записаться» в чате пришлёт ссылку с подтверждённым номером */}
          {info.whatsappBookingUrl && !isWa(wa) ? <p className="hint"><a className="btn small wa-book-link" href={info.whatsappBookingUrl} target="_blank" rel="noopener noreferrer">💬 {t('webWaBook')}</a></p>
            : info.whatsapp && !isWa(wa) && <p className="hint">{t('webWaPrefer')} <a href={waLink(info.whatsapp, t('webWaAsk'))} target="_blank" rel="noopener noreferrer">{t('webWaPreferLink')}</a></p>}</div>}
        loadShortDays={async (doctorId, serviceTypeId) => {
          const { data } = await getJson<Schemas['BookingServiceShortDay'][]>(url('/web/booking/short-days', code, query(doctorId, { serviceTypeId })))
          return data ?? []
        }}
        askTime={(a) => <WebTimeRequest code={code} lang={lang} info={info} serviceId={a.service.id} doctorId={a.doctorId} date={a.date}
          onSent={(r) => {
            setAsked(r)
            onBooked?.()
            done()
          }} />}
        contacts={(args) => <WebContacts {...args} t={t} lang={lang} code={code} info={info} onlyDoctorId={locked?.id ?? null}
          wa={isWa(wa) ? wa : null} waExpired={wa === 'expired'} onWaExpired={() => setWa('expired')} onBooked={(b) => {
          setBookedViaWa(isWa(wa))
          setBooked(b)
          onBooked?.()
          done()
        }} />} />
    </div>
  )
}

const isWa = (wa: WaNumber | 'expired' | null): wa is WaNumber => wa != null && wa !== 'expired'

/**
 * Шаг «Контакты» на сайте: имя, телефон с маской (+996 по умолчанию), комментарий, «откуда узнали»,
 * согласие. Имя и комментарий — без React-состояния (читаются при отправке): во встроенном браузере
 * Instagram клавиатура закрывалась от перерисовок во время набора (как в форме /join).
 */
function WebContacts({ chosen, active, onTaken, t, lang, code, info, onBooked, onlyDoctorId = null, wa = null, waExpired = false, onWaExpired }: ContactsArgs & {
  t: T; lang: Lang; code: string | null; info: WebBookingInfo; onBooked: (b: WebBooked) => void
  /** запись по ссылке врача — сервер примет её только к нему */
  onlyDoctorId?: number | null
  /** ссылка из чата WhatsApp: номер подтверждён (показываем маску), поле телефона не спрашиваем — заявка уходит с секретом */
  wa?: WaNumber | null
  /** пришёл по ссылке из WhatsApp, но она устарела — предупредить над полем телефона */
  waExpired?: boolean
  /** ссылку успели использовать или она истекла (409) — форма станет обычной, с телефоном */
  onWaExpired?: () => void
}) {
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  const [sourceId, setSourceId] = useState<number | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const commentRef = useRef<HTMLTextAreaElement>(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  const websiteRef = useRef<HTMLInputElement>(null)
  const holder = info.legalName || t('holderDefault')
  // Ребёнок (V310 бэкенда): детская клиника записывает только детей; смешанная — по галочке «Записываю ребёнка»
  const kidsOnly = info.audience === 'KIDS'
  const [childOn, setChildOn] = useState(false)
  const child = kidsOnly || childOn
  const childNameRef = useRef<HTMLInputElement>(null)
  const childAgeRef = useRef<HTMLInputElement>(null)
  const childBirthRef = useRef<HTMLInputElement>(null)

  const fail = (status: number, problem: SiteProblem | null) => {
    if (status === 0 || !problem) {
      setErrors({ form: t('noConnection') })
      return
    }
    if (problem.code === 'time-taken') {
      // Время успели занять (в том числе гонка в базе — 409): к шагу «Время» со свежей сеткой
      setErrors({})
      onTaken()
      return
    }
    if (problem.code === 'wa-link-expired') {
      onWaExpired?.()
      setErrors({ form: t('waLinkExpired') })
      return
    }
    if (problem.code === 'phone-booked') {
      setErrors({ form: `${t('webPhoneBooked')}${info.phones?.length ? `: ${info.phones.map((p) => `+${p}`).join(', ')}` : ''}.` })
      return
    }
    if (problem.code === 'too-many') {
      setErrors({ form: `${t('webTooMany')} ${callText(t, info.phones)}` })
      return
    }
    // Ошибки полей — по-русски от сервера; на кыргызском — своими словами
    const fields = Object.fromEntries((problem.errors ?? []).map((e) => [e.field, e.message]))
    const own = (key: string, fallback: string) => (fields[key] ? (lang === 'ru' ? fields[key] : t(fallback)) : '')
    const next = { name: own('fullName', 'nameRequired'), phone: own('phone', 'webPhoneRequired'), consent: own('consent', 'consentRequired'),
      comment: fields.comment ?? '', childName: own('childName', 'childNameRequired'), childAge: own('childAge', 'childAgeInvalid'),
      childBirth: own('childBirthDate', 'childBirthInvalid') }
    setErrors(Object.values(next).some(Boolean) ? next : { form: problem.detail || t('noConnection') })
  }

  const submit = async () => {
    if (!chosen) return
    const name = nameRef.current?.value.trim() ?? ''
    const childName = childNameRef.current?.value.trim() ?? ''
    const ageText = childAgeRef.current?.value.trim() ?? ''
    const birth = childBirthRef.current?.value ?? ''
    if (child && !childName) return setErrors({ childName: t('childNameRequired') })
    if (child && !ageText && !birth) return setErrors({ childAge: t('childAgeRequired') })
    if (child && !birth && !(Number(ageText) >= 0 && Number(ageText) <= 17)) return setErrors({ childAge: t('childAgeInvalid') })
    if (!name) return setErrors({ name: t('nameRequired') })
    if (!wa && !phone.trim()) return setErrors({ phone: t('webPhoneRequired') })
    if (!consent) return setErrors({ consent: t('consentRequired') })
    setErrors({})
    setSending(true)
    const { status, data, problem } = await postJson<WebBooked>(url('/web/booking', code), {
      ...(chosen.doctorId == null ? {} : { doctorId: chosen.doctorId }), serviceTypeId: chosen.service.id, startAt: chosen.startAt, fullName: name,
      // Ссылка из WhatsApp: номер возьмёт сервер из неё (подтверждён WhatsApp), свой не шлём
      ...(wa ? { waToken: wa.token } : { phone: phoneFromInput(phone) }), comment: commentRef.current?.value.trim() ?? '', consent: true, sourceId, website: websiteRef.current?.value ?? '',
      // Ребёнок: дата рождения главнее возраста; имя и телефон выше — родителя
      ...(child ? { childName, ...(birth ? { childBirthDate: birth } : { childAge: Number(ageText) }) } : {}),
      // Метка канала из ссылки (?from=instagram): заявка попадёт в «Пациенты от Tish» с этим каналом (V232)
      ...(channelSlug() ? { from: channelSlug() } : {}),
      // «Приведи друга»: код ссылки друга (?ref=…) — сервер запишет, кто пригласил (только нового пациента)
      ...(referralCode() ? { ref: referralCode() } : {}),
      ...(onlyDoctorId == null ? {} : { onlyDoctorId }),
    })
    setSending(false)
    if (data) onBooked(data)
    else fail(status, problem)
  }
  const err = (k: string) => errors[k] && <p className="error" role="alert">{errors[k]}</p>

  return (
    <form className="contacts-step" aria-label={t('wizStepContacts')} noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      {info.audience === 'MIXED' && (
        <label className="check web-child-toggle"><input type="checkbox" checked={childOn} onChange={(e) => { setChildOn(e.target.checked); setErrors({}) }} />
          {' '}{t('bookingChild')}</label>
      )}
      {child && (
        <fieldset className="web-child">
          <legend>{t('childTitle')}</legend>
          <label className="field"><span>{t('childName')}</span>
            <input ref={childNameRef} name="childName" maxLength={200} autoComplete="off" /></label>
          {err('childName')}
          <div className="web-child-age">
            <label className="field"><span>{t('childAge')}</span>
              <input ref={childAgeRef} name="childAge" inputMode="numeric" maxLength={2} autoComplete="off" /></label>
            <label className="field"><span>{t('childBirth')}</span>
              <input ref={childBirthRef} name="childBirthDate" type="date" /></label>
          </div>
          {err('childAge')}
          {err('childBirth')}
        </fieldset>
      )}
      <label className="field"><span>{child ? t('parentName') : t('patientName')}</span>
        <input ref={nameRef} name="fullName" maxLength={200} autoComplete="off" /></label>
      {err('name')}
      {waExpired && !errors.form && <p className="notice tone-wait" role="note">{t('waLinkExpired')}</p>}
      {wa ? (
        <div className="field"><span>{child ? t('parentPhone') : t('phone')}</span>
          <p className="wa-phone" role="note" aria-label={child ? t('parentPhone') : t('phone')}><span className="num">{wa.phone}</span>
            <span className="tone-ok"> ✓ {t('waPhoneVerified')}</span></p></div>
      ) : (
        <label className="field"><span>{child ? t('parentPhone') : t('phone')}</span><PhoneInput label={child ? t('parentPhone') : t('phone')} value={phone} onChange={(v) => { setPhone(v); setErrors({}) }} />
          <span className="hint">{t('webPhoneHint')}</span></label>
      )}
      {err('phone')}
      {/* Необязательное — свёрнуто: запись короче, кто хочет — раскроет */}
      <CommentField t={t} inputRef={commentRef} error={errors.comment} />
      {(info.sources ?? []).length > 0 && !sourceOpen && (
        <button type="button" className="link" onClick={() => setSourceOpen(true)}>＋ {t('sourceQuestion')}</button>
      )}
      {(info.sources ?? []).length > 0 && sourceOpen && (
        <div className="field">
          <span>{t('sourceQuestion')}</span>
          <div className="source-chips" role="group" aria-label={t('sourceQuestion')}>
            {(info.sources ?? []).map((c) => (
              <button key={c.id} type="button" className="source-chip" aria-pressed={sourceId === c.id}
                onClick={() => setSourceId(sourceId === c.id ? null : c.id)}>
                <span aria-hidden="true">{c.emoji}</span> {(lang === 'ky' && c.titleKy) || c.title}
              </button>
            ))}
          </div>
          <span className="hint">{t('sourceOptional')}</span>
        </div>
      )}
      {/* Ловушка для ботов: человек это поле не видит */}
      <input ref={websiteRef} className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors({}) }} />
        {' '}{t('consent', { holder })}</label>
      <details className="web-book-privacy">
        <summary>{t('privacy')}</summary>
        <h4>{t('privacyWho')}</h4><p>{[holder, info.address].filter(Boolean).join(', ')}</p>
        <h4>{t('privacyWhat')}</h4><p>{t('webPrivacyText')}</p>
        <h4>{t('privacyWhy')}</h4><p>{t('privacyWhyText')}</p>
        <h4>{t('privacyWhere')}</h4><p>{t('privacyWhereText')}</p>
        <h4>{t('privacyRights')}</h4><p>{t('privacyRightsText')}</p>
        <p><a href={`/privacy?lang=${lang}`} target="_blank" rel="noopener">{t('privacyFull')}</a></p>
      </details>
      {err('consent')}
      {err('form')}
      {chosen && <BookingPlate t={t} lang={lang} chosen={chosen} via={wa ? 'whatsapp' : 'call'} />}
      {active && <button type="submit" className="btn primary book-submit" disabled={sending}>{sending ? t('webSending') : t('webSubmit')}</button>}
      {info.telegramUrl && <p className="hint">{t('webTgHint')} <a href={withChannel(info.telegramUrl, channelSlug()) ?? info.telegramUrl} target="_blank" rel="noopener noreferrer">{t('webTgLink')}</a></p>}
    </form>
  )
}

/** Врач записи по его ссылке — сверху мастера: фото (или рисунок врача, как на сайте клиники) и имя; сменить нельзя — запись только к нему. */
function LockedDoctor({ t, doctor }: { t: T; doctor: WebBookingInfo['doctors'][number] }) {
  return (
    <div className="web-book-doctor" role="note" aria-label={t('lockedTitle')}>
      {doctor.photoUrl ? <img src={doctor.photoUrl} alt="" width={56} height={56} />
        : <span className="web-book-doctor-initials web-book-doctor-art" aria-hidden="true"><DoctorArt doc={doctor} /></span>}
      <div>
        <span className="web-book-doctor-label">{t('lockedTitle')}</span>
        <strong>{doctor.fullName}</strong>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'

import type { Schemas } from '../api/client'
import { PhoneInput } from '../clinic/PhoneInput'
import { phoneFromInput } from '../clinic/phone'
import { ContactLinks } from '../lib/ContactLinks'
import { hasDigits } from '../lib/personName'
import { Loading } from '../layout/Loading'
import { translator, type WebLang as Lang, type T } from '../patient/i18n'
import { stripLength } from '../patient/slots'
import { TimeWishFields } from '../patient/TimeAsk'
import { wishText, type TimeWish } from '../patient/timeWish'
import { channelSlug, getJson, postJson, type SiteProblem, type WebBookingInfo } from './web'
import { useWebChild } from './useWebChild'
import { WebChildFields } from './WebChild'
import '../patient/patient.css'

export type TimeRequested = Schemas['WebBookingServiceTimeRequested']

/** Адрес открытого API записи с кодом клиники (/c/<код>); кода нет — клиника №1. */
function url(path: string, code: string | null): string {
  return code ? `${path}?code=${encodeURIComponent(code)}` : path
}

/**
 * «Нет удобного времени? Подберите мне» на сайте клиники (V289 бэкенда) — самостоятельный компонент: его показывает и
 * мастер записи (WebBooking — услуга, врач и день уже выбраны), и страница клиники сама по себе (тогда пациент выбирает
 * услугу здесь). Это не запись: заявка уходит в лист ожидания клиники, клиника подберёт время и подтвердит по телефону
 * или в WhatsApp. Имя и комментарий — без React-состояния (читаются при отправке), как в форме записи: во встроенном
 * браузере Instagram клавиатура закрывалась от перерисовок.
 *
 * @param info ответ /web/booking, если он уже есть; нет — загрузим сами
 * @param serviceId услуга, выбранная в мастере; нет — выбрать здесь
 * @param onSent заявка ушла — хозяин сам покажет «Отправлено» ({@link TimeRequestSent}); нет — покажем здесь
 */
export function WebTimeRequest({ code, lang, info: given, serviceId, doctorId = null, date = null, onSent }: {
  code: string | null; lang: Lang; info?: WebBookingInfo; serviceId?: number; doctorId?: number | null; date?: string | null
  onSent?: (r: TimeRequested) => void
}) {
  const t = translator(lang)
  const [loaded, setLoaded] = useState<WebBookingInfo | null | 'error'>(given ?? null)
  const [sent, setSent] = useState<TimeRequested | null>(null)
  useEffect(() => {
    if (given) return
    void getJson<WebBookingInfo>(url('/web/booking', code)).then(({ data }) => setLoaded(data ?? 'error'))
  }, [code, given])
  const info = given ?? loaded
  if (info === null) return <Loading className="site-message" text={t('loading')} />
  if (info === 'error') return <p className="site-message">{t('noConnection')}</p>
  if (sent) return <TimeRequestSent t={t} lang={lang} sent={sent} />
  return <TimeRequestForm t={t} lang={lang} code={code} info={info} serviceId={serviceId} doctorId={doctorId} date={date}
    onSent={(r) => (onSent ? onSent(r) : setSent(r))} />
}

/** «Заявка отправлена»: это не запись — клиника подберёт время и подтвердит; позвонить или написать в WhatsApp. */
export function TimeRequestSent({ t, lang, sent }: { t: T; lang: Lang; sent: TimeRequested }) {
  return (
    <section className="web-book" aria-label={t('askSentTitle')}>
      <div className="success-head">
        <span className="success-mark" aria-hidden="true">✓</span>
        <h2>{t('askSentTitle')}</h2>
        <p role="status">{t('askSentWeb')}</p>
      </div>
      <dl className="web-book-summary">
        <dt>{t('service')}</dt><dd>{sent.serviceName}</dd>
        {sent.doctorName && <><dt>{t('doctor')}</dt><dd>{sent.doctorName}</dd></>}
        <dt>{t('webWhen')}</dt><dd>{wishText(t, lang, sent.date, sent.part)}</dd>
      </dl>
      <div className="site-actions"><ContactLinks className={null} phones={sent.phones} whatsapp={sent.whatsapp}
        waText={t('webWaTime', { service: sent.serviceName, when: wishText(t, lang, sent.date, sent.part) })}
        texts={{ call: t('call'), whatsapp: t('webWaSend') }} /></div>
    </section>
  )
}

function TimeRequestForm({ t, lang, code, info, serviceId, doctorId, date, onSent }: {
  t: T; lang: Lang; code: string | null; info: WebBookingInfo; serviceId?: number; doctorId: number | null; date: string | null
  onSent: (r: TimeRequested) => void
}) {
  const [service, setService] = useState<number | null>(serviceId ?? (info.services.length === 1 ? info.services[0]!.id : null))
  const [wish, setWish] = useState<TimeWish>({ date, part: 'ANY', comment: '' })
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const websiteRef = useRef<HTMLInputElement>(null)
  const holder = info.legalName || t('holderDefault')
  // Для ребёнка — как у записи с сайта (2026-12-17): детская клиника — только ребёнок, смешанная — по галочке
  const kid = useWebChild(info.audience)

  // Самозапись выключена (off) — заявку всё равно принимаем: это не запись; настраивается или пауза — нет
  if (!info.available && info.unavailable !== 'off') {
    return <p className="site-message" role="status">{info.unavailable === 'setting-up' ? t('settingUp') : t('webOff')}</p>
  }

  const fail = (status: number, problem: SiteProblem | null) => {
    if (status === 0 || !problem) return setErrors({ form: t('noConnection') })
    if (problem.code === 'too-many') return setErrors({ form: t('webTooMany') })
    const fields = Object.fromEntries((problem.errors ?? []).map((e) => [e.field, e.message]))
    const own = (key: string, fallback: string) => (fields[key] ? (lang === 'ru' ? fields[key] : t(fallback)) : '')
    const next = { name: own('fullName', 'nameRequired'), phone: own('phone', 'webPhoneRequired'), consent: own('consent', 'consentRequired'),
      comment: fields.comment ?? '', date: fields.date ?? '', service: fields.serviceTypeId ?? '',
      childName: own('childName', 'childNameRequired'), childAge: own('childAge', 'childAgeInvalid'), childBirth: own('childBirthDate', 'childBirthInvalid') }
    setErrors(Object.values(next).some(Boolean) ? next : { form: problem.detail || t('noConnection') })
  }

  const submit = async () => {
    const name = nameRef.current?.value.trim() ?? ''
    if (service == null) return setErrors({ service: t('askPickService') })
    const kidFields = kid.read()
    if ('error' in kidFields) return setErrors({ [kidFields.error[0]]: t(kidFields.error[1]) })
    if (!name || hasDigits(name)) return setErrors({ name: t(name ? 'nameDigits' : 'nameRequired') })
    if (!phone.trim()) return setErrors({ phone: t('webPhoneRequired') })
    if (!consent) return setErrors({ consent: t('consentRequired') })
    setErrors({})
    setSending(true)
    const { status, data, problem } = await postJson<TimeRequested>(url('/web/booking/time-request', code), {
      serviceTypeId: service, ...(doctorId == null ? {} : { doctorId }), ...(wish.date ? { date: wish.date } : {}), part: wish.part,
      fullName: name, phone: phoneFromInput(phone), comment: wish.comment.trim(), consent: true, website: websiteRef.current?.value ?? '',
      ...(channelSlug() ? { from: channelSlug() ?? undefined } : {}),
      ...kidFields.body,
    } satisfies Schemas['WebBookingControllerTimeForm'])
    setSending(false)
    if (data) onSent(data)
    else fail(status, problem)
  }
  const err = (k: string) => errors[k] && <p className="error" role="alert">{errors[k]}</p>

  return (
    <form className="contacts-step time-ask" aria-label={t('askTitle')} noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      {serviceId == null && (
        <label className="field"><span>{t('service')}</span>
          <select value={service ?? ''} onChange={(e) => { setService(e.target.value ? Number(e.target.value) : null); setErrors({}) }}>
            <option value="">{t('askPickService')}</option>
            {info.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      )}
      {err('service')}
      <TimeWishFields t={t} lang={lang} length={stripLength(info.daysAhead)} value={wish} onChange={(v) => { setWish(v); setErrors({}) }} />
      {err('date')}
      {err('comment')}
      <WebChildFields t={t} {...kid} err={err} onChange={() => setErrors({})} />
      <label className="field"><span>{kid.child ? t('parentName') : t('patientName')}</span>
        <input ref={nameRef} name="fullName" maxLength={200} autoComplete="off" /></label>
      {err('name')}
      <label className="field"><span>{kid.child ? t('parentPhone') : t('phone')}</span><PhoneInput label={kid.child ? t('parentPhone') : t('phone')} value={phone} onChange={(v) => { setPhone(v); setErrors({}) }} />
        <span className="hint">{t('askPhoneHint')}</span></label>
      {err('phone')}
      {/* Ловушка для ботов: человек это поле не видит */}
      <input ref={websiteRef} className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors({}) }} />
        {' '}{t('consent', { holder })}</label>
      {err('consent')}
      {err('form')}
      <button type="submit" className="btn primary book-submit" disabled={sending}>{sending ? t('askSending') : t('askSend')}</button>
    </form>
  )
}

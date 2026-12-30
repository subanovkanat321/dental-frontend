import { useState } from 'react'

import type { Schemas } from '../api/client'
import { LineIcon } from '../layout/LineIcon'
import { hasDigits } from '../lib/personName'
import { waLink } from '../lib/phone'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { waRequest } from '../lib/waHello'
import { bookingDays } from '../patient/i18n'
import { InAppHint } from './InAppHint'
import { keepLinks, requestUrl } from './requestLink'
import { HOURS, PARTS, WHATS, partText, whatText, whenText, type RequestLang, type What, type WishPart } from './requestText'
import { sendSite } from './web'
import './clinicRequest.css'

type Created = Schemas['ClinicRequestControllerCreated']
type OtherClinic = Schemas['OtherClinicsOtherClinic']

/** Дней сразу; остальные две недели — «Другой день»: ряд из четырнадцати кнопок на телефоне не читается. */
const DAYS = 6

const TEXTS = {
  ru: {
    form: (name: string) => `Записаться: ${name}`, what: 'Что нужно?', day: 'Какой день?', time: 'Во сколько?', any: 'Любой день', anyTime: 'Любое время',
    moreDays: 'Другой день', name: 'Как вас зовут', nameDigits: 'В имени не должно быть цифр', send: 'Записаться', sending: 'Отправляем…', cancel: 'Отмена', pickWhat: 'Выберите, что нужно',
    privacy: 'Нажимая «Записаться», вы соглашаетесь на', privacyLink: 'обработку данных', offline: 'Нет связи с интернетом — попробуйте ещё раз',
    last: 'Остался один шаг', lastText: 'Отправьте заявку клинике — сообщение уже готово. Клиника подтвердит время одним нажатием.',
    wa: 'Отправить в WhatsApp', tgTitle: 'Ответ — в Telegram', tgText: 'Напишем, как только клиника подтвердит время, и напомним о приёме. Бесплатно.',
    tg: 'Получить ответ в Telegram', mine: 'Моя заявка', close: 'Закрыть', inApp: 'Telegram не открывается? Нажмите ⋮ вверху → «Открыть в браузере» или', openTg: 'откройте приложение Telegram',
  },
  ky: {
    form: (name: string) => `Жазылуу: ${name}`, what: 'Эмне керек?', day: 'Кайсы күнү?', time: 'Саат канчада?', any: 'Каалаган күн', anyTime: 'Каалаган убакыт',
    moreDays: 'Башка күн', name: 'Атыңыз', nameDigits: 'Аты-жөнүндө сан болбошу керек', send: 'Жазылуу', sending: 'Жөнөтүлүүдө…', cancel: 'Жокко чыгаруу', pickWhat: 'Эмне керек экенин тандаңыз',
    privacy: '«Жазылуу» баскычын басуу менен', privacyLink: 'маалыматты иштетүүгө макул болосуз', offline: 'Интернет жок — кайра аракет кылыңыз',
    last: 'Бир кадам калды', lastText: 'Жазылууну клиникага жөнөтүңүз — билдирүү даяр. Клиника убакытты бир басуу менен ырастайт.',
    wa: 'WhatsApp’ка жөнөтүү', tgTitle: 'Жооп — Telegram’да', tgText: 'Клиника убакытты ырастаганда жазабыз жана кабыл алууну эскертебиз. Акысыз.',
    tg: 'Жоопту Telegram’дан алуу', mine: 'Менин жазылуум', close: 'Жабуу', inApp: 'Telegram ачылбай жатабы? Жогорудагы ⋮ → «Браузерде ачуу» басыңыз же', openTg: 'Telegram колдонмосун ачыңыз',
  },
  en: {
    form: (name: string) => `Book: ${name}`, what: 'What do you need?', day: 'Which day?', time: 'What time?', any: 'Any day', anyTime: 'Any time',
    moreDays: 'Another day', name: 'Your name', nameDigits: 'A name can’t contain digits', send: 'Book', sending: 'Sending…', cancel: 'Cancel', pickWhat: 'Choose what you need',
    privacy: 'By tapping “Book” you agree to', privacyLink: 'data processing', offline: 'No internet connection — please try again',
    last: 'One step left', lastText: 'Send the request to the clinic — the message is ready (in Russian). The clinic confirms the time in one tap.',
    wa: 'Send on WhatsApp', tgTitle: 'Get the answer in Telegram', tgText: 'We’ll message you once the clinic confirms, and remind you of the visit. Free.',
    tg: 'Get the answer in Telegram', mine: 'My request', close: 'Close', inApp: 'Telegram doesn’t open? Tap ⋮ at the top → “Open in browser” or', openTg: 'open the Telegram app',
  },
}

/**
 * Запись в стоматологию, которой ещё нет в Tish (владелец, 2026-12-30: «если не сделать онлайн-запись, то в чём разница с
 * 2ГИС»). Пациент выбирает работу, день и час; клиника получает готовое сообщение в WhatsApp со ссылкой и подтверждает
 * нажатием, без входа; ответ приходит пациенту в Telegram. Телефон не спрашиваем: клиника видит его в своём чате.
 */
export function ClinicAsk({ lang, clinic: c, onClose }: { lang: RequestLang; clinic: OtherClinic; onClose: () => void }) {
  const t = TEXTS[lang]
  const [what, setWhat] = useState<What | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [time, setTime] = useState<string | null>(null)
  const [part, setPart] = useState<WishPart>('ANY')
  const [allDays, setAllDays] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<Created | null>(null)

  if (created) return <Sent lang={lang} clinic={c} created={created} name={name} what={what!} when={(l) => whenText(l, date, time, part)} onClose={onClose} />

  const now = new Date().toISOString()
  const today = dateOf(now)
  // Последний час дня уже прошёл — сегодня не предлагаем
  const first = timeOf(now) < HOURS[HOURS.length - 1]! ? todayIn() : addDays(todayIn(), 1)
  const days = bookingDays(lang, todayIn(), 15).filter((d) => d.date >= first).slice(0, allDays ? 14 : DAYS)
  const hours = date === today ? HOURS.filter((h) => h > timeOf(now)) : HOURS

  const send = async () => {
    if (!what) return setError(t.pickWhat)
    if (hasDigits(name)) return setError(t.nameDigits)
    setBusy(true)
    setError(null)
    const { status, data, problem } = await sendSite<Created>('POST', `/web/clinics/others/${c.id}/requests`, {
      lang: lang === 'ky' ? 'ky' : 'ru', name: name.trim() || null, what, date, time, part: date && time ? 'ANY' : part,
    })
    setBusy(false)
    if (data) {
      keepLinks(data.patientToken, data.clinicToken)
      setCreated(data)
    } else setError(status === 0 ? t.offline : problem?.errors?.[0]?.message ?? problem?.detail ?? t.offline)
  }

  return (
    <div className="other-ask" role="group" aria-label={t.form(c.name)}>
      <strong>{t.what}</strong>
      <div className="city-chips" role="group" aria-label={t.what}>
        {WHATS.map((w) => <button key={w} type="button" aria-pressed={what === w} onClick={() => { setWhat(w); setError(null) }}>{whatText(lang, w)}</button>)}
      </div>
      <strong>{t.day}</strong>
      <div className="city-chips" role="group" aria-label={t.day}>
        <button type="button" aria-pressed={date == null} onClick={() => { setDate(null); setTime(null) }}>{t.any}</button>
        {days.map((d) => (
          <button key={d.date} type="button" aria-pressed={date === d.date} onClick={() => {
            setDate(d.date)
            setPart('ANY')
            if (d.date === today && time && time <= timeOf(now)) setTime(null)
          }}>{d.label}</button>
        ))}
        {!allDays && <button type="button" onClick={() => setAllDays(true)}>{t.moreDays}…</button>}
      </div>
      <strong>{t.time}</strong>
      <div className="city-chips" role="group" aria-label={t.time}>
        {date ? (
          <>
            <button type="button" aria-pressed={time == null} onClick={() => setTime(null)}>{t.anyTime}</button>
            {hours.map((h) => <button key={h} type="button" className="num" aria-pressed={time === h} onClick={() => setTime(h)}>{h}</button>)}
          </>
        ) : PARTS.map((p) => <button key={p} type="button" aria-pressed={part === p} onClick={() => setPart(p)}>{p === 'ANY' ? t.anyTime : partText(lang, p)}</button>)}
      </div>
      <label className="field"><span>{t.name}</span><input value={name} maxLength={60} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn primary" disabled={busy} onClick={() => void send()}>{busy ? t.sending : t.send}</button>
      <p className="hint small">{t.privacy} <a href="/privacy" target="_blank" rel="noopener noreferrer">{t.privacyLink}</a>.</p>
      <button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button>
    </div>
  )
}

/** Заявка создана: клиника узнает о ней из WhatsApp — его отправляет сам пациент; ответ — в Telegram. */
function Sent({ lang, clinic: c, created, name, what, when, onClose }: {
  lang: RequestLang; clinic: OtherClinic; created: Created; name: string; what: What; when: (lang: RequestLang) => string; onClose: () => void
}) {
  const t = TEXTS[lang]
  // Сообщение читает клиника: с английской страницы — по-русски
  const theirs = lang === 'en' ? 'ru' : lang
  const text = waRequest(theirs, { name, what: whatText(theirs, what).toLowerCase(), when: when(theirs), link: requestUrl(created.clinicToken) })
  return (
    <div className="other-ask request-sent" role="group" aria-label={t.form(c.name)}>
      <p className="request-step"><strong>{t.last}</strong><span>{t.lastText}</span></p>
      <a className="btn primary request-wa" data-own-icons href={waLink(c.whatsapp!, text)} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={20} />{t.wa}</a>
      {created.botUrl && (
        <div className="request-tg">
          <p className="request-step"><strong>{t.tgTitle}</strong><span>{t.tgText}</span></p>
          <a className="btn" data-own-icons data-tone="info" href={created.botUrl} target="_blank" rel="noopener noreferrer"><LineIcon name="telegram" size={20} />{t.tg}</a>
          <InAppHint url={created.botUrl} text={t.inApp} link={t.openTg} />
        </div>
      )}
      <div className="request-foot">
        <a href={`/z#${created.patientToken}`}>{t.mine}</a>
        <button type="button" className="link" onClick={onClose}>{t.close}</button>
      </div>
    </div>
  )
}

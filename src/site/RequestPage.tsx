import { useCallback, useEffect, useState, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { LineIcon } from '../layout/LineIcon'
import { TimeInput } from '../layout/TimeInput'
import { copyText } from '../lib/clipboard'
import { withCity } from '../lib/clinicSearch'
import { waLink } from '../lib/phone'
import { addDays, dateOf, timeOf, todayIn } from '../lib/time'
import { waHello, waRequest } from '../lib/waHello'
import { bookingDays } from '../patient/i18n'
import { InAppHint } from './InAppHint'
import { LangSwitch } from './LangSwitch'
import { translator, type LinkLang } from './linkPage'
import { whatText, whenText, type RequestView } from './requestText'
import { clinicLinkOf } from './requestLink'
import { getJson, sendSite, useSiteLang } from './web'
import { xrayToken } from './xrayToken'
import './clinicRequest.css'

type Page = Schemas['ClinicRequestControllerPage']

const TEXTS = {
  ru: {
    forClinic: 'Заявка на приём', from: 'Пациент выбрал вашу клинику на tish.kg', patient: 'Пациент', noName: 'Имя — в вашем чате', what: 'Что нужно', when: 'Удобно',
    confirm: 'Подтвердить: {when}', other: 'Другое время', pick: 'Когда сможете принять?', day: 'День', time: 'Время', otherDay: 'Другая дата', ok: 'Подтвердить время',
    decline: 'Не сможем принять', confirmed: 'Вы подтвердили приём', declined: 'Вы ответили, что не сможете принять', told: 'Пациент получил ответ в Telegram.',
    tell: 'Напишите пациенту ответ в том же чате:', copy: 'Скопировать ответ', copied: 'Скопировано — вставьте в чат', change: 'Изменить время', willCome: 'Пациент придёт',
    answerYes: 'Здравствуйте! Вы записаны: {when}. {clinic}', answerNo: 'Здравствуйте! К сожалению, сейчас не сможем вас принять. {clinic}',
    patientCancelled: 'Пациент отменил заявку', patientCancelledHint: 'Это время можно отдать другому.',
    promo: 'Хотите, чтобы пациенты видели ваше свободное время и записывались сами?', join: 'Подключить Tish бесплатно',
    mine: 'Ваша заявка', wait: 'Ждём ответа клиники', waitSeen: 'Клиника открыла заявку — скоро ответит.', waitNew: 'Клиника ещё не открыла заявку. Отправьте её в WhatsApp, если не успели.',
    sendWa: 'Отправить в WhatsApp', write: 'Написать клинике', call: 'Позвонить', route: 'Маршрут', yes: 'Клиника ждёт вас', coming: 'Приду', thanks: 'Клиника знает, что вы придёте.',
    cancel: 'Отменить', cancelAsk: 'Точно отменить заявку?', cancelYes: 'Да, отменить', keep: 'Нет, оставить', no: 'Клиника не сможет принять', noHint: 'Выберите другую — в каталоге есть клиники со свободным временем.',
    cancelled: 'Вы отменили заявку', catalog: 'Все стоматологии', tgTitle: 'Ответ — в Telegram', tgText: 'Напишем, когда клиника ответит, и напомним о приёме.',
    tgRemind: 'Напомнить о приёме', tgRemindText: 'Пришлём напоминание в Telegram за день до приёма.', tg: 'Подключить Telegram', tgOn: 'Ответ и напоминание придут в Telegram.',
    inApp: 'Telegram не открывается? Нажмите ⋮ вверху → «Открыть в браузере» или', openTg: 'откройте приложение Telegram',
    gone: 'Заявка не найдена или уже удалена: мы храним их 30 дней.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
  },
  ky: {
    forClinic: 'Кабыл алууга жазылуу', from: 'Бейтап tish.kg сайтынан сиздин клиниканы тандады', patient: 'Бейтап', noName: 'Аты — чатыңызда', what: 'Эмне керек', when: 'Ыңгайлуу убакыт',
    confirm: 'Ырастоо: {when}', other: 'Башка убакыт', pick: 'Качан кабыл ала аласыз?', day: 'Күнү', time: 'Убактысы', otherDay: 'Башка күн', ok: 'Убакытты ырастоо',
    decline: 'Кабыл ала албайбыз', confirmed: 'Сиз кабыл алууну ырастадыңыз', declined: 'Сиз кабыл ала албай турганыңызды жооп бердиңиз', told: 'Бейтап жоопту Telegram’дан алды.',
    tell: 'Бейтапка ошол эле чатта жооп жазыңыз:', copy: 'Жоопту көчүрүү', copied: 'Көчүрүлдү — чатка коюңуз', change: 'Убакытты өзгөртүү', willCome: 'Бейтап келет',
    answerYes: 'Саламатсызбы! Сиз жазылдыңыз: {when}. {clinic}', answerNo: 'Саламатсызбы! Тилекке каршы, азыр сизди кабыл ала албайбыз. {clinic}',
    patientCancelled: 'Бейтап жазылуудан баш тартты', patientCancelledHint: 'Бул убакытты башкага берсе болот.',
    promo: 'Бейтаптар бош убактыңызды көрүп, өздөрү жазылсын дейсизби?', join: 'Tish’ти акысыз кошуу',
    mine: 'Сиздин жазылууңуз', wait: 'Клиниканын жообун күтүп жатабыз', waitSeen: 'Клиника жазылууну ачты — жакында жооп берет.', waitNew: 'Клиника жазылууну ача элек. Жөнөтө элек болсоңуз, WhatsApp’ка жөнөтүңүз.',
    sendWa: 'WhatsApp’ка жөнөтүү', write: 'Клиникага жазуу', call: 'Чалуу', route: 'Жол', yes: 'Клиника сизди күтөт', coming: 'Келем', thanks: 'Клиника келериңизди билет.',
    cancel: 'Баш тартуу', cancelAsk: 'Жазылуудан чын эле баш тартасызбы?', cancelYes: 'Ооба, баш тартам', keep: 'Жок, калтыруу', no: 'Клиника кабыл ала албайт', noHint: 'Башкасын тандаңыз — каталогдо бош убактысы бар клиникалар бар.',
    cancelled: 'Сиз жазылуудан баш тарттыңыз', catalog: 'Бардык стоматологиялар', tgTitle: 'Жооп — Telegram’да', tgText: 'Клиника жооп бергенде жазабыз жана кабыл алууну эскертебиз.',
    tgRemind: 'Кабыл алууну эскертүү', tgRemindText: 'Кабыл алуудан бир күн мурун Telegram’га эскертүү жөнөтөбүз.', tg: 'Telegram’ды кошуу', tgOn: 'Жооп жана эскертүү Telegram’га келет.',
    inApp: 'Telegram ачылбай жатабы? Жогорудагы ⋮ → «Браузерде ачуу» басыңыз же', openTg: 'Telegram колдонмосун ачыңыз',
    gone: 'Жазылуу табылган жок же өчүрүлгөн: биз аларды 30 күн сактайбыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
  },
} as const

type T = (key: keyof (typeof TEXTS)['ru'], vars?: Record<string, string | number>) => string
type Act = (path: string, body?: unknown) => Promise<boolean>
type Side = { t: T; lang: LinkLang; r: RequestView; act: Act; busy: boolean }

/** 'завтра, 31 декабря, в 15:00' — назначенное время приёма. */
const visitText = (lang: LinkLang, instant: string) => whenText(lang, dateOf(instant), timeOf(instant))

/**
 * Заявка на приём в стоматологию не из Tish — по ссылке /z#<секрет> (V596 бэкенда), без входа. Секрета два: клиника видит,
 * кто и когда хочет прийти, и подтверждает нажатием; пациент — ответ, адрес, «Приду» и «Отменить». Что показать, решает
 * сервер (`side`).
 */
export function RequestPage() {
  const token = xrayToken()
  const [lang, setLang] = useSiteLang()
  const t: T = translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)
  const [page, setPage] = useState<Page | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'offline'>(token ? 'loading' : 'gone')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!token) return
    const { status, data } = await getJson<Page>(`/web/z/${token}`)
    if (data) setPage(data)
    // Связь пропала на открытой странице — прежнее остаётся на экране
    setState((old) => (data ? 'ok' : status === 0 ? (old === 'ok' ? 'ok' : 'offline') : 'gone'))
  }, [token])

  useEffect(() => {
    void getJson<Page>(`/web/z/${token}`).then(({ status, data }) => {
      if (data) setPage(data)
      setState(data ? 'ok' : token && status === 0 ? 'offline' : 'gone')
    })
    // Вернулись из Telegram или WhatsApp — там могли подключить ответы, а клиника ответить
    const back = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [token, load])

  const act: Act = async (path, body) => {
    setBusy(true)
    setError(null)
    const { status, data, problem } = await sendSite<Page>('PUT', `/web/z/${token}/${path}`, body ?? {})
    setBusy(false)
    if (data) {
      setPage(data)
      return true
    }
    setError(status === 0 ? t('offline') : problem?.errors?.[0]?.message ?? problem?.detail ?? t('offline'))
    // Тем временем пациент отменил или клиника ответила — показываем, как есть
    if (status === 409 || status === 404) await load()
    return false
  }

  const r = page?.request
  return (
    <main className="site-page supplier-order request-page">
      <LangSwitch lang={lang} onChange={setLang} />
      {state === 'loading' && <p className="hint">…</p>}
      {state === 'gone' && <p role="alert">{t('gone')}</p>}
      {state === 'offline' && <p role="alert">{t('offline')}</p>}
      {state === 'ok' && r && (r.side === 'CLINIC'
        ? <ClinicSide t={t} lang={lang} r={r} act={act} busy={busy} />
        : <PatientSide t={t} lang={lang} r={r} act={act} busy={busy} botUrl={page.botUrl} token={token!} />)}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  )
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="request-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function ClinicSide({ t, lang, r, act, busy }: Side) {
  const [picking, setPicking] = useState(false)
  // День и час пациент назвал сам и они ещё впереди — клинике остаётся одно нажатие
  const exact = r.wishDay && r.wishTime && `${r.wishDay}T${r.wishTime}` > `${todayIn()}T${timeOf(new Date().toISOString())}`
  const answered = r.status === 'CONFIRMED' || r.status === 'DECLINED'
  return (
    <>
      <header className="supplier-head">
        <p className="supplier-clinic">{r.clinicName}</p>
        <h1>{t('forClinic')}</h1>
        <p className="hint">{t('from')}</p>
      </header>
      <section className="supplier-card">
        <Facts rows={[
          [t('patient'), r.name ?? <span className="hint">{t('noName')}</span>],
          [t('what'), whatText(lang, r.what)],
          [t('when'), whenText(lang, r.wishDay, r.wishTime, r.wishPart)],
        ]} />
      </section>
      {r.status === 'CANCELLED' && (
        <section className="supplier-card supplier-closed" role="status"><h2>{t('patientCancelled')}</h2><p>{t('patientCancelledHint')}</p></section>
      )}
      {answered && !picking && (
        <section className={r.status === 'CONFIRMED' ? 'supplier-card request-yes' : 'supplier-card'} role="status">
          <h2>{r.status === 'CONFIRMED' ? t('confirmed') : t('declined')}</h2>
          {r.visitAt && <p className="request-time">{visitText(lang, r.visitAt)}</p>}
          {r.coming && r.status === 'CONFIRMED' && <p>✓ {t('willCome')}</p>}
          {r.told ? <p>{t('told')}</p> : <Reply t={t} lang={lang} r={r} />}
          <button type="button" className="link" onClick={() => setPicking(true)}>{r.status === 'CONFIRMED' ? t('change') : t('other')}</button>
        </section>
      )}
      {r.status === 'NEW' && !picking && (
        <div className="request-actions">
          {exact ? (
            <>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void act('time', { date: r.wishDay, time: r.wishTime })}>
                {t('confirm', { when: whenText(lang, r.wishDay, r.wishTime) })}
              </button>
              <button type="button" className="btn" onClick={() => setPicking(true)}>{t('other')}</button>
            </>
          ) : <PickTime t={t} lang={lang} r={r} act={act} busy={busy} onDone={() => setPicking(false)} />}
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void act('decline')}>{t('decline')}</button>
        </div>
      )}
      {picking && r.status !== 'CANCELLED' && <PickTime t={t} lang={lang} r={r} act={act} busy={busy} onDone={() => setPicking(false)} />}
      <footer className="request-promo"><p>{t('promo')}</p><a className="btn" href="/start?from=request">{t('join')}</a></footer>
    </>
  )
}

/** Клиника выбирает день и час: ближайшие дни — кнопками, остальное — календарём. */
function PickTime({ t, lang, r, act, busy, onDone }: Side & { onDone: () => void }) {
  const today = todayIn()
  const start = r.visitAt ? dateOf(r.visitAt) : r.wishDay && r.wishDay >= today ? r.wishDay : ''
  const [date, setDate] = useState(start)
  const [time, setTime] = useState(r.visitAt ? timeOf(r.visitAt) : r.wishTime ?? '')
  return (
    <section className="supplier-card" aria-label={t('pick')}>
      <h2>{t('pick')}</h2>
      <div className="city-chips" role="group" aria-label={t('day')}>
        {bookingDays(lang, today, 5).map((d) => <button key={d.date} type="button" aria-pressed={date === d.date} onClick={() => setDate(d.date)}>{d.label}</button>)}
      </div>
      <div className="request-pick">
        <label className="field"><span>{t('otherDay')}</span>
          <DateInput weekday short locale={lang} min={today} max={addDays(today, 90)} value={date} aria-label={t('otherDay')} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field"><span>{t('time')}</span><TimeInput value={time} onChange={setTime} locale={lang} hours={{ from: 8, to: 20 }} aria-label={t('time')} /></label>
      </div>
      <button type="button" className="btn primary" disabled={busy || !date || !time}
        onClick={() => void act('time', { date, time }).then((ok) => { if (ok) onDone() })}>{t('ok')}</button>
    </section>
  )
}

/** Пациент не подключил Telegram — ответ клиника вставляет в чат, где получила ссылку. */
function Reply({ t, lang, r }: Pick<Side, 't' | 'lang' | 'r'>) {
  const [copied, setCopied] = useState(false)
  const clinic = [r.clinicName, r.address && withCity(r.address, r.city)].filter(Boolean).join(', ')
  const text = r.status === 'CONFIRMED' && r.visitAt ? t('answerYes', { when: visitText(lang, r.visitAt), clinic }) : t('answerNo', { clinic })
  return (
    <div className="request-reply">
      <p>{t('tell')}</p>
      <blockquote>{text}</blockquote>
      <button type="button" className="btn" onClick={() => void copyText(text).then(setCopied)}>{copied ? `✓ ${t('copied')}` : t('copy')}</button>
    </div>
  )
}

function PatientSide({ t, lang, r, act, busy, botUrl, token }: Side & { botUrl?: string; token: string }) {
  const [asking, setAsking] = useState(false)
  const waiting = r.status === 'NEW'
  const confirmed = r.status === 'CONFIRMED'
  const live = waiting || confirmed
  // Клиника заявку не открывала — главное сейчас её отправить
  const send = waiting && !r.seen && Boolean(r.whatsapp)
  const wa = waRequest(lang, { name: r.name, what: whatText(lang, r.what).toLowerCase(), when: whenText(lang, r.wishDay, r.wishTime, r.wishPart), link: clinicLinkOf(token) })
  const title = waiting ? t('wait') : confirmed ? t('yes') : r.status === 'DECLINED' ? t('no') : t('cancelled')
  return (
    <>
      <header className="supplier-head">
        <p className="supplier-clinic">{r.clinicName}</p>
        <h1>{t('mine')}</h1>
      </header>
      <section className={confirmed ? 'supplier-card request-yes' : 'supplier-card'} role="status">
        <h2>{title}</h2>
        {confirmed && r.visitAt && <p className="request-time">{visitText(lang, r.visitAt)}</p>}
        {waiting && <p>{r.seen ? t('waitSeen') : t('waitNew')}</p>}
        {confirmed && r.coming && <p>✓ {t('thanks')}</p>}
        {r.status === 'DECLINED' && <p>{t('noHint')}</p>}
        <Facts rows={[
          [t('what'), whatText(lang, r.what)],
          ...(waiting ? [[t('when'), whenText(lang, r.wishDay, r.wishTime, r.wishPart)] as [string, ReactNode]] : []),
          ...(r.address && live ? [['📍', <>{withCity(r.address, r.city)} · <a href={`https://2gis.kg/search/${encodeURIComponent(withCity(r.address, r.city))}`} target="_blank" rel="noopener noreferrer">{t('route')}</a></>] as [string, ReactNode]] : []),
        ]} />
        {send && (
          <a className="btn primary request-wa" data-own-icons href={waLink(r.whatsapp!, wa)} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={20} />{t('sendWa')}</a>
        )}
        {confirmed && !r.coming && <button type="button" className="btn primary" disabled={busy} onClick={() => void act('coming', { coming: true })}>{t('coming')}</button>}
        {!live && <a className="btn primary" href="/clinics">{t('catalog')}</a>}
      </section>
      {live && botUrl && !r.telegram && (
        <section className="supplier-card request-tg">
          <p className="request-step"><strong>{confirmed ? t('tgRemind') : t('tgTitle')}</strong><span>{confirmed ? t('tgRemindText') : t('tgText')}</span></p>
          <a className="btn" data-own-icons data-tone="info" href={botUrl} target="_blank" rel="noopener noreferrer"><LineIcon name="telegram" size={20} />{t('tg')}</a>
          <InAppHint url={botUrl} text={t('inApp')} link={t('openTg')} />
        </section>
      )}
      {live && r.telegram && <p className="hint">✓ {t('tgOn')}</p>}
      {live && (
        <div className="other-actions">
          {r.whatsapp && !send && (
            <a className="btn" data-own-icons data-tone="wa" href={waLink(r.whatsapp, waHello(lang))} target="_blank" rel="noopener noreferrer"><LineIcon name="whatsapp" size={18} />{t('write')}</a>
          )}
          {r.phone && <a className="btn" data-own-icons data-tone="info" href={`tel:+${r.phone}`}><LineIcon name="phone" size={18} />{t('call')}</a>}
        </div>
      )}
      {live && (asking ? (
        <div className="request-cancel" role="group" aria-label={t('cancelAsk')}>
          <p>{t('cancelAsk')}</p>
          <button type="button" className="btn danger" disabled={busy} onClick={() => void act('coming', { coming: false }).then(() => setAsking(false))}>{t('cancelYes')}</button>
          <button type="button" className="btn" onClick={() => setAsking(false)}>{t('keep')}</button>
        </div>
      ) : <button type="button" className="link request-cancel-ask" onClick={() => setAsking(true)}>{t('cancel')}</button>)}
    </>
  )
}

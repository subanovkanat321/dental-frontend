import { useCallback, useEffect, useState } from 'react'

import { ApiError, forgetPatientLogin, patientLoginStatus, startPatientLogin, type PatientLoginStatus } from '../api/client'
import { POLL_MS } from '../layout/TelegramLogin'
import { LangSwitch } from '../site/LangSwitch'
import { PatientShowcase } from '../site/PatientShowcase'
import { SiteHeader } from '../site/SiteHeader'
import { TelegramPerks } from '../site/TelegramPerks'
import { useSiteLang } from '../site/web'
import '../site/site.css'
import { LOGO, LOGO_BIG } from '../lib/logo'

const TEXTS = {
  ru: {
    title: 'Мой кабинет',
    lead: 'Приёмы всей семьи, план лечения с ценами, оплаты, снимки и бонусы — в одном месте.',
    how: 'Вход — через Telegram: откроется бот Tish, нажмите «✅ Подтвердить», и кабинет откроется сам. Пароль и SMS не нужны.',
    button: 'Войти через Telegram',
    waiting: 'Ждём подтверждения в Telegram…',
    open: 'Открыть Telegram',
    cancel: 'Отмена',
    cancelled: 'Вход отменён в Telegram.',
    expired: 'Время на подтверждение вышло — нажмите «Войти через Telegram» ещё раз.',
    noTelegram: 'Нет Telegram? Запишитесь на странице клиники — клиника подтвердит запись звонком.',
    catalog: 'Найти клинику',
    clinics: 'Вход для клиник',
    offline: 'Нет связи с сервером',
  },
  ky: {
    title: 'Менин кабинетим',
    lead: 'Бүт үй-бүлөнүн кабыл алуулары, баалары менен дарылоо планы, төлөмдөр, сүрөттөр жана бонустар — бир жерде.',
    how: 'Кирүү — Telegram аркылуу: Tish боту ачылат, «✅ Ырастоо» басыңыз, кабинет өзү ачылат. Сырсөз жана SMS керек эмес.',
    button: 'Telegram аркылуу кирүү',
    waiting: 'Telegramда ырастоону күтүп жатабыз…',
    open: 'Telegramды ачуу',
    cancel: 'Жокко чыгаруу',
    cancelled: 'Кирүү Telegramда жокко чыгарылды.',
    expired: 'Ырастоо убактысы бүттү — «Telegram аркылуу кирүү» дегенди кайра басыңыз.',
    noTelegram: 'Telegram жокпу? Клиниканын баракчасынан жазылыңыз — клиника чалып ырастайт.',
    catalog: 'Клиника табуу',
    clinics: 'Клиникалар үчүн кирүү',
    offline: 'Сервер менен байланыш жок',
  },
} as const

type View = { kind: 'idle'; note?: string } | { kind: 'waiting'; link: string }

/**
 * Вход пациента в «Мой кабинет» вне Telegram (tish.kg/my, приложение Tish; ADR 0011 бэкенда): «Войти через Telegram» → бот
 * Tish «Это вы входите?» → «✅ Подтвердить» → опрос раз в 2 секунды получает сессию пациента → страница перезагружается в
 * экраны пациента. Ожидание переживает перезагрузку (сервер помнит вход по cookie). Ни номера, ни ссылки не храним.
 * Вид — как страницы сайта (шапка сайта, стиль /about); на ноутбуке (от 1000px) — две колонки: вход слева, «что даст
 * Telegram» справа (2026-12-17, владелец: «на ноуте открывается в режиме телефона»). Под входом — «Что видит пациент»
 * (PatientShowcase, 2026-12-18): семья и приём, зубы в 3D, план с ценами, отчёт PDF и бонусы — макетами с вымышленными
 * данными; на ноутбуке — под обеими колонками во всю ширину.
 */
export function PatientLogin() {
  const [lang, setLang] = useSiteLang()
  const t = TEXTS[lang]
  const [view, setView] = useState<View>({ kind: 'idle' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = `${t.title} — Tish`
  }, [t.title])

  const apply = useCallback((s: PatientLoginStatus, wasWaiting: boolean) => {
    if (s.state === 'done') {
      window.location.assign('/my')
      return false
    }
    if (s.state === 'waiting' && s.link) {
      setView({ kind: 'waiting', link: s.link })
      return true
    }
    setView({ kind: 'idle', note: s.state === 'cancelled' ? 'cancelled' : wasWaiting ? 'expired' : undefined })
    return false
  }, [])

  useEffect(() => {
    let alive = true
    patientLoginStatus().then((s) => { if (alive) apply(s, false) }).catch(() => {})
    return () => { alive = false }
  }, [apply])

  const waiting = view.kind === 'waiting'
  useEffect(() => {
    if (!waiting) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      clearTimeout(timer)
      let more = true
      try {
        const s = await patientLoginStatus()
        if (!alive) return
        more = apply(s, true)
      } catch {
        // нет связи на секунду — спросим снова
      }
      if (alive && more) timer = setTimeout(() => void poll(), POLL_MS)
    }
    timer = setTimeout(() => void poll(), POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') void poll() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [waiting, apply])

  const start = async () => {
    setError('')
    setBusy(true)
    try {
      const started = await startPatientLogin()
      setView({ kind: 'waiting', link: started.link })
      try {
        window.open(started.link, '_blank', 'noopener')
      } catch {
        // окно не дали открыть — остаётся кнопка «Открыть Telegram»
      }
    } catch (e) {
      setError(e instanceof ApiError && e.status !== 0 ? e.message : t.offline)
    } finally {
      setBusy(false)
    }
  }
  const cancel = () => {
    void forgetPatientLogin().catch(() => {})
    setView({ kind: 'idle' })
  }

  return (
    <main className="site-page wide tish-look patient-login">
      <SiteHeader back={lang === 'ky' ? 'Артка' : 'Назад'}>
        {/* Знак Tish — на главную tish.kg (владелец 2026-12-18: «как из этой страницы попасть на главную?») */}
        <span className="site-top-right">
          <LangSwitch lang={lang} onChange={setLang} compact />
          <a className="site-brand" href="/" aria-label={lang === 'ky' ? 'Tish — башкы бет' : 'Tish — главная'}>
            <img src={LOGO} alt="" width={26} height={26} /><span className="site-brand-name"> Tish</span></a>
        </span>
      </SiteHeader>
      <div className="patient-login-grid">
      <div className="patient-login-main">
      <header className="site-hero">
        <img src={LOGO_BIG} alt="" width={72} height={72} />
        <div>
          <h1>{t.title}</h1>
          <p>{t.lead}</p>
        </div>
      </header>
      {view.kind === 'waiting' ? (
        <section className="site-card" aria-live="polite">
          <p className="strong">{t.waiting}</p>
          <a className="btn primary" href={view.link} target="_blank" rel="noopener noreferrer">{t.open}</a>
          <button type="button" className="btn" onClick={cancel}>{t.cancel}</button>
        </section>
      ) : (
        <section className="site-card">
          <p>{t.how}</p>
          {view.note && <p className="hint" role="status">{view.note === 'cancelled' ? t.cancelled : t.expired}</p>}
          <button type="button" className="btn primary" disabled={busy} onClick={() => void start()}>{t.button}</button>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      )}
      <p className="hint">{t.noTelegram} <a href="/clinics">{t.catalog}</a></p>
      {/* Что будет после входа (владелец 2026-12-18: «показать, что есть в кабинете: 3D, отчёты…»); кнопка входа — выше, на первом экране */}
      </div>
      <PatientShowcase lang={lang} className="patient-login-show" />
      {/* Что даст вход через Telegram; кнопка своя — «Войти через Telegram» слева */}
      <TelegramPerks lang={lang} href={null} />
      </div>
      <footer className="site-footer"><a href="/login">{t.clinics}</a> · <a href={`/privacy?lang=${lang}`}>{lang === 'ky' ? 'Купуялуулук' : 'Конфиденциальность'}</a></footer>
    </main>
  )
}

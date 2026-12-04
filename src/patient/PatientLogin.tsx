import { useCallback, useEffect, useState } from 'react'

import { ApiError, forgetPatientLogin, patientLoginStatus, startPatientLogin, type PatientLoginStatus } from '../api/client'
import { POLL_MS } from '../layout/TelegramLogin'
import { TelegramPerks } from '../site/TelegramPerks'
import { useSiteLang } from '../site/web'
import '../site/site.css'

const TEXTS = {
  ru: {
    title: 'Мои записи',
    lead: 'Ваши записи к врачу, перенос и отмена, «Моя улыбка» — как в боте Tish в Telegram.',
    how: 'Вход — через Telegram: откроется бот Tish, нажмите «✅ Подтвердить», и эта страница откроется сама. Пароль и SMS не нужны.',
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
    title: 'Менин жазылууларым',
    lead: 'Доктурга жазылууларыңыз, которуу жана жокко чыгаруу, «Менин жылмаюум» — Telegramдагы Tish ботундагыдай.',
    how: 'Кирүү — Telegram аркылуу: Tish боту ачылат, «✅ Ырастоо» басыңыз, бул бет өзү ачылат. Сырсөз жана SMS керек эмес.',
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
 * Вход пациента «Мои записи» вне Telegram (tish.kg/my, приложение Tish; ADR 0011 бэкенда): «Войти через Telegram» → бот
 * Tish «Это вы входите?» → «✅ Подтвердить» → опрос раз в 2 секунды получает сессию пациента → страница перезагружается в
 * экраны пациента. Ожидание переживает перезагрузку (сервер помнит вход по cookie). Ни номера, ни ссылки не храним.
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
    <main className="site-page patient-login">
      <div className="lang-switch" role="group" aria-label="Тил / Язык">
        <button type="button" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>Русский</button>
        <button type="button" aria-pressed={lang === 'ky'} onClick={() => setLang('ky')}>Кыргызча</button>
      </div>
      <header className="site-hero">
        <img src={`${import.meta.env.BASE_URL}tishka.svg`} alt="" width={72} height={69} />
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
      {/* Что даст вход через Telegram; кнопка своя — «Войти через Telegram» выше */}
      <TelegramPerks lang={lang} href={null} />
      <p className="hint">{t.noTelegram} <a href="/clinics">{t.catalog}</a></p>
      <footer className="site-footer"><a href="/login">{t.clinics}</a> · <a href={`/privacy?lang=${lang}`}>{lang === 'ky' ? 'Купуялуулук' : 'Конфиденциальность'}</a></footer>
    </main>
  )
}

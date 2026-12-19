import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useState } from 'react'

import { ApiError, api, botUsername, exchangeCabinetLink, webConfig, type Schemas } from '../../api/client'
import { rememberLaunch } from '../../lib/deepLink'
import { isCabinetPath } from '../../lib/route'
import { telegram } from '../../lib/telegram'
import { Loading } from '../../layout/Loading'
import { normalizeLang, type Lang } from '../i18n'
import { Cabinet } from './Cabinet'
import { cabinetText } from './texts'
import './cabinet.css'

type Me = Schemas['BookingViewsMe']

const PatientApp = lazy(() => import('../PatientApp'))

/** Язык страниц без входа: по браузеру (ky…) — данных пациента ещё нет. */
const browserLang = (): Lang => normalizeLang(typeof navigator === 'undefined' ? null : navigator.language)

/**
 * Одна ссылка — один обмен, даже если React вызвал эффект дважды (StrictMode) или страница перерисовалась: второй
 * POST с тем же секретом вернул бы «устарела» и закрыл только что открытый кабинет.
 */
const exchanges = new Map<string, Promise<void>>()

/**
 * Ссылка из бота /me#t=<секрет> (секрет уже снят с адреса — takeCabinetToken): меняем его на cookie-сессию пациента. Не
 * вышло (использована, истекла, чужая) — если сессия уже есть (открыли ту же ссылку второй раз), просто кабинет; иначе
 * «Ссылка устарела» с кнопкой в бота.
 */
export function CabinetEnter({ token, onDone }: { token: string; onDone: () => void }) {
  const [state, setState] = useState<'wait' | 'stale' | 'offline'>('wait')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    const key = `${token}:${attempt}`
    if (!exchanges.has(key)) exchanges.set(key, exchangeCabinetLink(token))
    exchanges.get(key)!.then(() => { if (alive) onDone() }, async (e: unknown) => {
      if (e instanceof ApiError && e.status === 0) {
        if (alive) setState('offline')
        return
      }
      const me = await api.GET('/api/patient/me').catch(() => null)
      if (!alive) return
      if (me?.data?.patientLogin) onDone()
      else setState('stale')
    })
    return () => { alive = false }
  }, [token, attempt, onDone])
  const t = cabinetText(browserLang())
  if (state === 'stale') return <CabinetStale used />
  if (state === 'offline') {
    return (
      <StaleShell title={t('noConnection')}>
        <button type="button" className="cab-btn primary" onClick={() => { setState('wait'); setAttempt((a) => a + 1) }}>{t('retry')}</button>
      </StaleShell>
    )
  }
  return <div className="cab cab-stale"><p className="cab-muted" role="status">{t('entering')}</p></div>
}

/**
 * «Ссылка устарела» (used) или «откройте кабинет из бота» — на /me без входа. Кнопка ведёт в бота t.me/<бот>?start=cabinet:
 * бот сразу присылает новую ссылку. Запасной путь — «Войти через Telegram» (/my, подтверждение в боте).
 */
export function CabinetStale({ used = false }: { used?: boolean }) {
  const t = cabinetText(browserLang())
  const config = useQuery({ queryKey: ['web-config'], queryFn: webConfig, staleTime: Infinity })
  const bot = botUsername(config.data ?? null)
  return (
    <StaleShell title={used ? t('staleTitle') : t('title')} text={used ? t('staleText') : t('staleNone')}>
      {bot && <a className="cab-btn primary" href={`https://t.me/${bot}?start=cabinet`}>{t('openBot')}</a>}
      <a className="cab-btn" href="/my">{t('loginInstead')}</a>
    </StaleShell>
  )
}

function StaleShell({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <div className="cab cab-stale">
      <div className="cab-bg" aria-hidden="true"><i className="b1" /><i className="b2" /><i className="b3" /><i className="b4" /></div>
      <main className="cab-glass cab-stale-card">
        <span className="cab-stale-icon" aria-hidden="true">⌛</span>
        <h1>{title}</h1>
        {text && <p className="cab-muted">{text}</p>}
        <div className="cab-actions">{children}</div>
      </main>
    </div>
  )
}

/**
 * Кабинет и переход в экраны записи (PatientApp) без перезагрузки: в Telegram подпись запуска живёт в этой странице, а
 * «Перенести», «Записаться», «План» — экраны PatientApp (firstScreen читает ?screen=… через rememberLaunch). В браузере
 * адрес меняется на /my (шаг истории): «Назад» возвращает в кабинет.
 */
export function CabinetRoute({ me, startInApp = false }: { me: Me; startInApp?: boolean }) {
  const [app, setApp] = useState(startInApp)
  useEffect(() => {
    const back = () => setApp(!isCabinetPath() && !telegram())
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  if (app) return <Suspense fallback={<Loading className="screen" />}><PatientApp me={me} onCabinet={() => {
    if (!telegram()) window.history.pushState(null, '', '/my')
    setApp(false)
  }} /></Suspense>
  return (
    <Cabinet me={me} onOpenApp={(search) => {
      rememberLaunch(search)
      if (!telegram()) window.history.pushState(null, '', `/my${search}`)
      setApp(true)
    }} />
  )
}

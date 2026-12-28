import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'

import { ApiError, api, botUsername, exchangeCabinetLink, webConfig, WEB_CONFIG_KEY } from '../../api/client'
import { LineIcon } from '../../layout/LineIcon'
import { Loading } from '../../layout/Loading'
import { normalizeLang, type Lang } from '../i18n'
import { cabinetText } from './texts'
import '../app/app.css'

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
        <button type="button" className="btn primary" onClick={() => { setState('wait'); setAttempt((a) => a + 1) }}>{t('retry')}</button>
      </StaleShell>
    )
  }
  return <div className="pa pa-gate"><Loading delay={0} text={t('entering')} /></div>
}

/**
 * «Ссылка устарела» (used) или «откройте кабинет из бота» — на /me без входа. Кнопка ведёт в бота t.me/<бот>?start=cabinet:
 * бот сразу присылает новую ссылку. Запасной путь — «Войти через Telegram» (/my, подтверждение в боте).
 */
export function CabinetStale({ used = false }: { used?: boolean }) {
  const t = cabinetText(browserLang())
  const config = useQuery({ queryKey: WEB_CONFIG_KEY, queryFn: webConfig, staleTime: Infinity })
  const bot = botUsername(config.data ?? null)
  return (
    <StaleShell title={used ? t('staleTitle') : t('title')} text={used ? t('staleText') : t('staleNone')}>
      {bot && <a className="btn primary" href={`https://t.me/${bot}?start=cabinet`}>{t('openBot')}</a>}
      <a className="btn" href="/my">{t('loginInstead')}</a>
    </StaleShell>
  )
}

function StaleShell({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="pa pa-gate">
      <main className="pa-card pa-gate-card">
        <span className="pa-ico is-lg tone-wait" aria-hidden="true"><LineIcon name="hourglass" size={26} /></span>
        <h1>{title}</h1>
        {text && <p className="pa-hint">{text}</p>}
        <div className="pa-gate-actions">{children}</div>
      </main>
    </div>
  )
}

import { useEffect } from 'react'

import './labApp.css'
import { LabApp } from './LabApp'
import { LabLogin } from './LabLogin'
import { useSiteLang } from '../web'
import { useLabSession } from './useLabSession'

/** Кабинет лаборатории — /l без секрета (V547 бэкенда): вход по номеру, который подтверждает Telegram, а за ним — приложение. */
export function LabCabinet() {
  const [lang, setLang] = useSiteLang()
  const { view, busy, login, logout, load, patch } = useLabSession()
  const entered = view.kind === 'ok'
  useEffect(() => { if (entered) forgetSignup() }, [entered])
  useEffect(addManifest, [])
  return view.kind === 'ok'
    ? <LabApp lang={lang} onLang={setLang} data={view.data} offline={view.offline} load={load} patch={patch} onLogout={logout} />
    : <LabLogin lang={lang} onLang={setLang} view={view} busy={busy} onLogin={(name) => void login(name)} onCancel={() => void logout()} />
}

/** Вошли — метка «?new=1» (ссылка «Регистрация лаборатории») больше не нужна: иначе после выхода снова открылась бы форма, а не вход. */
function forgetSignup() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('new')) return
  url.searchParams.delete('new')
  window.history.replaceState(window.history.state, '', url)
}

/**
 * Кабинет ставят на экран телефона как приложение. Манифест — только здесь: на странице по ссылке («/l#c.…» у клиники) он
 * подменил бы её адресом кабинета, и значок на экране открывал бы вход лаборатории.
 */
function addManifest() {
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = '/lab.webmanifest'
  document.head.append(link)
  return () => link.remove()
}

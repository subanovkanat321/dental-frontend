import './labApp.css'
import { LabApp } from './LabApp'
import { LabLogin } from './LabLogin'
import { useSiteLang } from '../web'
import { useLabSession } from './useLabSession'

/** Кабинет лаборатории — /l без секрета (V547 бэкенда): вход по номеру, который подтверждает Telegram, а за ним — приложение. */
export function LabCabinet() {
  const [lang, setLang] = useSiteLang()
  const { view, busy, login, logout, load, patch } = useLabSession()
  return view.kind === 'ok'
    ? <LabApp lang={lang} onLang={setLang} data={view.data} offline={view.offline} load={load} patch={patch} onLogout={logout} />
    : <LabLogin lang={lang} onLang={setLang} view={view} busy={busy} onLogin={(name) => void login(name)} onCancel={() => void logout()} />
}

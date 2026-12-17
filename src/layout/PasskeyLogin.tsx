import { useState } from 'react'

import { ApiError, passkeyLogin, passkeyLoginOptions } from '../api/client'
import { getPasskey, PasskeyCancelled } from '../lib/passkey'

/**
 * «Войти по отпечатку / Face ID» на странице входа (passkey, ADR 0018 бэкенда): запрос с сервера → телефон или ноутбук
 * спрашивает палец, лицо или PIN → ответ на сервер → вход. Логин не нужен: телефон сам покажет ключи Tish. Кнопку
 * показывает Login — только если сервер настроен и браузер умеет (passkeySupported). Закрыли окно телефона — молча.
 */
export function PasskeyLogin({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const enter = async () => {
    setError('')
    setBusy(true)
    try {
      const started = await passkeyLoginOptions()
      const credential = await getPasskey(started.options)
      await passkeyLogin(started.requestId, credential)
      onDone()
    } catch (e) {
      if (!(e instanceof PasskeyCancelled)) setError(e instanceof ApiError || e instanceof Error ? e.message : 'Не получилось — попробуйте ещё раз')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="passkey-login">
      <button type="button" className="btn passkey-btn" disabled={busy} onClick={() => void enter()}>
        <span aria-hidden="true">🔐</span> {busy ? 'Приложите палец или посмотрите в камеру…' : 'Войти по отпечатку / Face ID'}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

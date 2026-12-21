import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { HelpHint } from '../help/HelpHint'
import { confirmOwner, lockEnabled, lockSupported, rememberLock } from '../native/appLock'
import { isNativeApp } from '../native/native'

/**
 * «Блокировка по Face ID / отпечатку» в «Моём профиле» — только в приложении из магазина и только если телефон умеет
 * спросить лицо, палец или код. Включаем после успешной проверки: иначе можно запереть себя. Работает на этом телефоне
 * и на сервер не уходит (src/native/appLock.ts).
 */
export function AppLockSection() {
  const native = isNativeApp()
  const supported = useQuery({ queryKey: ['app-lock-supported'], queryFn: lockSupported, enabled: native })
  const [on, setOn] = useState(lockEnabled)
  const [error, setError] = useState<string | null>(null)
  if (!native || !supported.data) return null
  const toggle = async () => {
    setError(null)
    if (!(await confirmOwner())) {
      setError(on ? 'Не подтвердили — блокировка осталась включённой.' : 'Не подтвердили — блокировку не включили.')
      return
    }
    rememberLock(!on)
    setOn(!on)
  }
  return (
    <section className="settings-group" aria-label="Блокировка приложения">
      <h2>Блокировка приложения</h2>
      <div className="card-block">
        <p className="hint setting-sub">Tish просит лицо, палец или код телефона при запуске и после выхода из приложения
          <HelpHint title="Блокировка приложения">Данные пациентов не откроются, если телефон взял посторонний.
            Лицо и отпечаток проверяет сам телефон, Tish их не видит. Включено только на этом телефоне. Пароль и
            вход через Telegram остаются как были: блокировка закрывает экран, а не выход из аккаунта.</HelpHint></p>
        <label className="check">
          <input type="checkbox" checked={on} onChange={() => void toggle()} />
          Просить Face ID / отпечаток при запуске
        </label>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </section>
  )
}

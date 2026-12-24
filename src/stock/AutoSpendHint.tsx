import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ApiError, unwrap, type Schemas } from '../api/client'

/** «Не сейчас» — на этом устройстве больше не показываем (в хранилище — только флаг). */
const KEY = 'tish.auto-spend-hint.dismissed'

function dismissed(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Подсказка руководителю, когда остатки уже внесены: материалы могут списываться сами при «Приём состоялся». Включается
 * только его нажатием — это меняет цифры склада.
 */
export function AutoSpendHint({ counted }: { counted: boolean }) {
  const client = useQueryClient()
  const [hidden, setHidden] = useState(dismissed)
  const settings = useQuery({ queryKey: ['stock-settings'], queryFn: () => unwrap(api.GET('/api/supplies/settings')),
    enabled: counted && !hidden, retry: false })
  const on = useMutation<Schemas['StockSettingsView'], ApiError>({
    mutationFn: () => unwrap(api.PUT('/api/supplies/settings', { body: { autoSpend: true } })),
    onSuccess: (saved) => client.setQueryData(['stock-settings'], saved),
  })
  if (!counted || hidden || !settings.data || settings.data.autoSpend !== false) return null
  const hide = () => {
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      // Хранилище закрыто (приватный режим) — просто скрыть до перезагрузки
    }
    setHidden(true)
  }
  return (
    <aside className="card-block" aria-label="Подсказка: списывать материалы само">
      <p><strong>📦 Списывать материалы само?</strong></p>
      <p className="hint">Нажали «Приём состоялся» — материалы услуги спишутся со склада по норме. Выключить — в настройках склада.</p>
      <div className="actions">
        <button type="button" className="btn primary small" disabled={on.isPending} onClick={() => on.mutate()}>Включить</button>
        <button type="button" className="btn ghost small" onClick={hide}>Не сейчас</button>
      </div>
      {on.error && <p className="error" role="alert">{on.error.message}</p>}
    </aside>
  )
}

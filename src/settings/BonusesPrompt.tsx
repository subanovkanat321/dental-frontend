import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'

/** Скрыл подсказку — на этом устройстве больше не показываем (в хранилище — только флаг, без данных пациентов). */
const KEY = 'tish.bonuses-prompt.dismissed'

function dismissed(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Мягкая подсказка руководителю на «Настройки → Главное»: «Бонусы как в супермаркете» — пока бонусы клиники выключены
 * (бэкенд V288, по умолчанию выключены). Один раз: «Не сейчас» или «Включить» — и больше не показываем; включили сами —
 * тоже не показываем. Ничего не включает сама: только ведёт на страницу «Бонусы пациентам».
 */
export function BonusesPrompt() {
  const [hidden, setHidden] = useState(dismissed)
  const settings = useQuery({ queryKey: ['cashback-settings'], queryFn: () => unwrap(api.GET('/api/clinic/cashback')), enabled: !hidden, retry: false })
  if (hidden || !settings.data || settings.data.enabled) return null
  const hide = () => {
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      // Хранилище закрыто (приватный режим) — просто скрыть до перезагрузки
    }
    setHidden(true)
  }
  return (
    <aside className="card-block settings-tip" aria-label="Подсказка: бонусы пациентам">
      <p><strong>🎁 Бонусы как в супермаркете</strong></p>
      <p className="hint">
        С каждой оплаты пациенту — бонусы (например, 5 %), при следующем визите он списывает их как скидку. Бот сам пишет
        «+N бонусов за визит», а приветственные бонусы за подписку по QR на стойке приводят пациентов в бот. По умолчанию выключено.
      </p>
      <div className="actions">
        <a className="btn primary small" href="#/settings/attract/cashback" onClick={hide}>Включить бонусы</a>
        <button type="button" className="btn ghost small" onClick={hide}>Не сейчас</button>
      </div>
    </aside>
  )
}

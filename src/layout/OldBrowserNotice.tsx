import { useState } from 'react'

import { chromeMajor } from '../lib/browser'

/**
 * «Браузер устарел» (2026-12-18, компьютер клиники с Chrome 90): Tish рассчитан на Chrome/Edge 109 и новее (последний для
 * Windows 7/8.1). В старом браузере часть экранов собирается неправильно — вёрстка опирается на новые возможности CSS,
 * которых в нём нет. Плашка говорит, как обновить; ✕ — скрыть до закрытия вкладки (sessionStorage, без личных данных).
 */
const MIN_CHROME = 109
const HIDDEN = 'tish.old-browser-hidden'

export function OldBrowserNotice({ ua = navigator.userAgent }: { ua?: string }) {
  const version = chromeMajor(ua)
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(HIDDEN) === '1'
    } catch {
      return false
    }
  })
  if (version == null || version >= MIN_CHROME || hidden) return null
  const edge = /Edg\//.test(ua)
  const hide = () => {
    setHidden(true)
    try {
      sessionStorage.setItem(HIDDEN, '1')
    } catch {
      // приватный режим — скроем до перезагрузки
    }
  }
  return (
    <section className="notices" aria-label="Браузер устарел">
      <div className="notice tone-wait">
        <span className="notice-ico" aria-hidden="true">!</span>
        <span className="notice-text">
          Браузер устарел ({edge ? 'Edge' : 'Chrome'} {version}) — часть экранов Tish может выглядеть неправильно. Обновите его:{' '}
          {edge ? '⋯ → Справка и отзывы → О программе Microsoft Edge' : '⋮ → Справка → О браузере Google Chrome'}, затем «Перезапустить».
        </span>
        <button type="button" className="notice-close" aria-label="Скрыть подсказку" title="Скрыть подсказку" onClick={hide}>✕</button>
      </div>
    </section>
  )
}

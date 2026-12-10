import type { ReactNode, RefObject } from 'react'

/**
 * Кнопка «▾ / ▴» в конце ряда. `badge` — число нового на скрытых вкладках (точкой с числом), `loud` — ждёт действия.
 */
export function FitMore({ open, onToggle, badge = 0, loud = false, controls }: {
  open: boolean; onToggle: () => void; badge?: number; loud?: boolean; controls?: string
}) {
  const label = `Все вкладки${!open && badge > 0 ? ` (новое в скрытых: ${badge})` : ''}`
  return (
    <button type="button" className="fit-more" aria-label={label} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={open ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
      </svg>
      {!open && badge > 0 && <span className={`fit-more-badge${loud ? '' : ' quiet'}`} aria-hidden="true">{badge > 99 ? '99+' : badge}</span>}
    </button>
  )
}

/** Скрытая копия вкладок для замера (без ссылок и ролей: читалки её не видят). */
export function FitMeasure({ refEl, className, children }: { refEl: RefObject<HTMLDivElement | null>; className: string; children: ReactNode }) {
  return <div ref={refEl} className={`fit-measure ${className}`} aria-hidden="true" inert>{children}</div>
}

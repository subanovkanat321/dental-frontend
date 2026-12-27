import type { ReactNode } from 'react'

/** Зуб «водяным знаком»: силуэт одним цветом (`currentColor`), как логотип. Цвет и прозрачность — в CSS (`.empty-mark`). */
function ToothMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="44 26 212 332" aria-hidden="true" focusable="false">
      <path d="M150,66 C134,42 104,32 82,48 C56,67 53,106 62,142 C68,167 80,184 85,212 C92,252 94,300 107,328 C114,344 131,343 136,326 C143,302 138,262 150,262 C162,262 157,302 164,326 C169,343 186,344 193,328 C206,300 208,252 215,212 C220,184 232,167 238,142 C247,106 244,67 218,48 C196,32 166,42 150,66 Z"
        fill="currentColor" fillOpacity=".35" stroke="currentColor" strokeWidth="10" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Пустое состояние: полупрозрачный зуб, фраза, подсказка и действие — вместо голой серой строки.
 * Обычное — на месте целого экрана или списка (зуб крупно, по центру); `compact` — мелкий блок
 * внутри карточки (долги, оплаты, снимки): зуб маленьким значком слева, строкой. `fill` — пустой
 * весь подраздел: без карточки, прямо на фоне страницы, по центру всей свободной высоты до низа окна
 * (зуб — водяным знаком). В узких местах (карточка справа, форма) — обычный или `compact`.
 */
export function EmptyState({ title, children, action, compact, fill }: {
  title: string
  children?: ReactNode
  action?: ReactNode
  compact?: boolean
  fill?: boolean
}) {
  return (
    <div className={['empty-state', compact ? 'compact' : '', fill ? 'fill' : ''].filter(Boolean).join(' ')}>
      <ToothMark className="empty-mark" />
      <div className="empty-body">
        <p className="empty-title">{title}</p>
        {children && <p className="hint">{children}</p>}
      </div>
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

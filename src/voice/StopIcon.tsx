import './talk.css'

/**
 * Знак «остановить» на шаре, пока «Альтрон» говорит: нажатие на шар обрывает ответ. Белый квадрат с тенью — читается
 * поверх живого шара в обеих темах. Тёмного круга под ним нет намеренно: круг посреди шара выглядел бы зрачком, а глаз
 * в Tish не рисуем (владелец, 2026-12-06).
 */
export function StopIcon() {
  return (
    <svg className="stop-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect className="stop-icon-mark" x="5" y="5" width="14" height="14" rx="3.2" />
    </svg>
  )
}

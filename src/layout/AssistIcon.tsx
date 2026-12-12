/**
 * Значок ИИ-ассистента Tish: «волна голоса» (четыре столбика разной высоты) и искра справа сверху — линейный, цветом
 * текста (`currentColor`). Один на телефоне (круглая кнопка посередине нижнего меню) и на компьютере (круглая кнопка
 * справа внизу), чтобы ассистент узнавался одинаково (2026-12-12, владелец: «как в банковском приложении»).
 */
export function AssistIcon() {
  return (
    <svg className="assist-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 11v3M7 8v9M10.5 10v5M14 12.5v2.5" />
      <path d="M18 3.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" strokeWidth={1.6} />
    </svg>
  )
}

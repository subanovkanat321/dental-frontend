import { useState } from 'react'

import { MENU_ICONS } from '../../layout/menuIconPaths'

/**
 * Количество к заказу: «−» [число] «+» и единица рядом. Кнопки 44×44 на телефоне (на компьютере компактнее, purchase.css),
 * поле можно набрать с цифровой клавиатуры. «−» не опускает ниже 1: на 1 он становится корзиной «убрать из заказа»
 * (если передан onRemove; без него — просто неактивен).
 */
export function QtyStepper({ name, unit, value, onChange, onRemove }: {
  /** Название материала — для подписей кнопок («Увеличить количество Адгезив») */
  name: string
  unit: string
  value: number
  onChange: (n: number) => void
  onRemove?: () => void
}) {
  const [text, setText] = useState(String(value))
  // Число поменялось снаружи (кнопка, чип, ответ сервера) — поле показывает его
  const [shown, setShown] = useState(value)
  if (value !== shown) {
    setShown(value)
    setText(String(value))
  }
  const typed = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 5)
    setText(digits)
    const n = Number(digits)
    if (digits !== '' && n >= 1 && n !== value) onChange(n)
  }
  const blur = () => {
    if (text === '0' && onRemove) onRemove()
    else if (text === '' || Number(text) < 1) setText(String(value))
  }
  const removing = value <= 1 && onRemove != null
  return (
    <span className="qty-stepper" role="group" aria-label={`Количество: ${name}`}>
      {removing ? (
        <button type="button" className="qty-btn qty-remove" aria-label={`Убрать из заказа: ${name}`} title="Убрать из заказа" onClick={onRemove}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            {MENU_ICONS.trash}
          </svg>
        </button>
      ) : (
        <button type="button" className="qty-btn" aria-label={`Уменьшить количество ${name}`} disabled={value <= 1}
          onClick={() => onChange(Math.max(1, value - 1))}>−</button>
      )}
      <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" className="qty-input num" aria-label={`Сколько заказать: ${name}`}
        value={text} onChange={(e) => typed(e.target.value)} onBlur={blur} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }} />
      <button type="button" className="qty-btn" aria-label={`Увеличить количество ${name}`} onClick={() => onChange(value + 1)}>+</button>
      <span className="qty-unit hint">{unit}</span>
    </span>
  )
}

/** Чипы-подсказки количества («на месяц: 11», «до минимума: 2»): нажали — число поставлено; совпадает — подсвечен. */
export function QtyHints({ hints, value, onPick }: { hints: { label: string; n: number }[]; value: number; onPick: (n: number) => void }) {
  if (hints.length === 0) return null
  return (
    <span className="qty-hints">
      {hints.map((h) => (
        <button key={h.label} type="button" className="chip qty-hint" aria-pressed={h.n === value} onClick={() => onPick(h.n)}>
          {h.label}: <span className="num">{h.n}</span>
        </button>
      ))}
    </span>
  )
}

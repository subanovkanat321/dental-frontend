import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { useSwipeDown } from '../layout/useSwipeDown'
import { useBack } from '../lib/back'
import { matches } from '../lib/useMedia'

export interface MenuOption<T extends string | number> {
  id: T
  text: string
  /** Перед текстом: номер стадии и т. п. */
  badge?: ReactNode
  /** Короче — на кнопке на телефоне (в списке всегда полный текст). */
  short?: string
}

/**
 * Выпадающий список атласа (2026-12-13, владелец: «сделай дропдауны, чтобы не было так много кнопок»).
 * Свой, а не системный `<select>` и не общий `layout/Select`: атлас тёмный, бывает на весь экран
 * (Fullscreen API) — список рисуется внутри атласа, а не в body, иначе его не видно. Телефон — лист снизу.
 * Кнопка: подпись мелко («Схема»), выбранное крупно; список — role="listbox", пункты — role="option".
 */
export function AtlasMenu<T extends string | number>({ label, value, options, onChange, up = false, className }: {
  label: string
  value: T
  options: readonly MenuOption<T>[]
  onChange: (id: T) => void
  /** Список вверх — для меню в нижней панели. */
  up?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()
  const current = options.find((o) => o.id === value) ?? options[0]!
  // Телефон: список — лист снизу (atlas.css, 700px): потянуть вниз или «Назад» — закрыть
  const sheet = open && matches('(max-width: 700px)')
  useBack(sheet ? () => setOpen(false) : null)
  useSwipeDown(list, sheet ? () => setOpen(false) : null)

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    // Открыли — фокус на выбранном пункте (стрелки сразу работают)
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const pick = (id: T) => {
    setOpen(false)
    button.current?.focus()
    if (id !== value) onChange(id)
  }
  const keys = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    } else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) {
      e.preventDefault()
      pick(options[i]!.id)
    }
  }

  return (
    <div ref={root} className={['atlas-menu', up ? 'up' : '', open ? 'open' : '', className ?? ''].join(' ').replace(/\s+/g, ' ').trim()}>
      <button ref={button} type="button" className="atlas-menu-btn" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${current.text}`} onClick={() => setOpen(!open)}>
        <span className="atlas-menu-label" aria-hidden="true">{label}</span>
        <span className="atlas-menu-value" aria-hidden="true">
          {current.badge}
          {current.short ? <><span className="atlas-menu-long">{current.text}</span><span className="atlas-menu-short">{current.short}</span></> : current.text}
        </span>
        <span className="atlas-menu-arrow" aria-hidden="true" />
      </button>
      {open && (
        <>
          <div className="atlas-menu-shade" aria-hidden="true" onClick={() => setOpen(false)} />
          <ul ref={list} id={listId} className="atlas-menu-list" role="listbox" aria-label={label} onKeyDown={keys}>
            <li className="atlas-menu-title" role="presentation">{label}</li>
            {options.map((o) => (
              <li key={String(o.id)} role="option" tabIndex={-1} aria-selected={o.id === value} onClick={() => pick(o.id)}>
                {o.badge}{o.text}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

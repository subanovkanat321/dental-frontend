import { useState, type ReactNode } from 'react'

import { useMedia } from '../lib/useMedia'
import { useRowFit } from './rowFit'

/**
 * Ряд кнопок над списком клиник. Телефон и планшет — все в одну строку, листается пальцем; компьютер — сколько помещается по ширине,
 * остальные по «Ещё · N». chosen — номер нажатой: она на виду всегда.
 */
export function FitLine({ name, className, buttons, chosen, more, less }: {
  name: string; className: string; buttons: { label: string; button: ReactNode }[]; chosen: number; more: string; less: string
}) {
  const wide = useMedia('(min-width: 1000px)')
  const [open, setOpen] = useState(false)
  const { row, shown } = useRowFit(wide && !open, buttons.map((b) => b.label).join('|'), chosen)
  const visible = shown ? shown.map((i) => buttons[i]!) : buttons
  const left = buttons.length - visible.length
  return (
    <div ref={row} className={`finder-line ${className}`} role="group" aria-label={name}>
      {visible.map((b) => b.button)}
      {/* Пока ширину не померили (shown нет), «Ещё» тоже в ряду: её ширина нужна */}
      {wide && (open || left > 0 || !shown) && (
        <button type="button" className="finder-more" aria-expanded={open} aria-label={`${name}: ${open ? less : more}`} onClick={() => setOpen(!open)}>
          {open ? less : `${more} · ${left || buttons.length}`}
        </button>
      )}
    </div>
  )
}

import { useState } from 'react'

import { listText } from './labListTexts'
import { LOWER_LEFT, LOWER_RIGHT, teethOf, toggleTooth, UPPER_LEFT, UPPER_RIGHT } from './labTeethCodes'
import type { LinkLang } from './linkPage'

/** Зубы нажатием: номера сами попадают в поле — печатать «36, 37» в перчатках неудобно. Поле остаётся: бывает «вся челюсть». */
export function LabTeeth({ lang, value, onChange }: { lang: LinkLang; value: string; onChange: (value: string) => void }) {
  const tr = listText(lang)
  const [open, setOpen] = useState(false)
  const picked = teethOf(value)
  const row = (teeth: number[]) => (
    <div className="lab-teeth-row">
      {teeth.map((n) => (
        <button key={n} type="button" aria-label={tr('tooth', { n })} aria-pressed={picked.includes(n)} onClick={() => onChange(toggleTooth(value, n))}>{n}</button>
      ))}
    </div>
  )
  return (
    <div className="lab-teeth">
      <button type="button" className="btn small lab-chip" aria-expanded={open} onClick={() => setOpen(!open)}>🦷 {tr(open ? 'hide' : 'pick')}</button>
      {open && (
        <div role="group" aria-label={tr('chart')}>
          <p className="hint small">{tr('upper')}</p>
          {row(UPPER_RIGHT)}
          {row(UPPER_LEFT)}
          <p className="hint small">{tr('lower')}</p>
          {row(LOWER_RIGHT)}
          {row(LOWER_LEFT)}
        </div>
      )}
    </div>
  )
}

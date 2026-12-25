import { useState, type ReactNode } from 'react'

import { listText } from './labListTexts'
import type { LinkLang } from './linkPage'

/** Сколько законченных работ видно сразу: старые нужны редко, а клиники и оплата — ниже них. */
const SHOWN = 3

/** Группа заказов; fold — видны первые, остальные по кнопке. */
export function LabGroup<T>({ lang, label, list, row, fold = false }: { lang: LinkLang; label: string; list: T[]; row: (item: T) => ReactNode; fold?: boolean }) {
  const [all, setAll] = useState(false)
  if (list.length === 0) return null
  const cut = fold && !all && list.length > SHOWN + 1
  return (
    <section className="supplier-card" aria-label={label}>
      <h2>{label} <span className="hint">{list.length}</span></h2>
      <ul className="lab-board">{(cut ? list.slice(0, SHOWN) : list).map(row)}</ul>
      {cut && <button type="button" className="btn" onClick={() => setAll(true)}>{listText(lang)('more', { n: list.length - SHOWN })}</button>}
    </section>
  )
}

export function LabSearch({ lang, value, onChange }: { lang: LinkLang; value: string; onChange: (value: string) => void }) {
  const label = listText(lang)('search')
  return <input type="search" className="lab-search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
}

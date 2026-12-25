import { useState } from 'react'

import { addDays, todayIn } from '../lib/time'
import { listText } from './labListTexts'
import type { LinkLang } from './linkPage'

export type UrgentItem = { key: string; number: number; clinic: string; work: string; dueOn: string; open: () => void }

const SHOWN = 5

/** Просрочено, сегодня и завтра — наряды клиник из Tish и свои заказы вместе: с этого начинают день. */
export function LabUrgent({ lang, items }: { lang: LinkLang; items: UrgentItem[] }) {
  const tr = listText(lang)
  const [all, setAll] = useState(false)
  const today = todayIn()
  const until = addDays(today, 1)
  const list = items.filter((i) => i.dueOn <= until).sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  if (list.length === 0) return null
  const when = (i: UrgentItem) => i.dueOn < today ? 'late' : i.dueOn === today ? 'today' : 'tomorrow'
  const counts = (['late', 'today', 'tomorrow'] as const).map((k) => ({ k, n: list.filter((i) => when(i) === k).length })).filter((c) => c.n > 0)
  return (
    <section className="supplier-card" aria-label={tr('urgent')}>
      <h2>{tr('urgent')}</h2>
      <p className="hint">{counts.map((c) => `${tr(c.k)}: ${c.n}`).join(' · ')}</p>
      <ul className="lab-board">
        {(all || list.length <= SHOWN + 1 ? list : list.slice(0, SHOWN)).map((i) => (
          <li key={i.key}>
            <button type="button" className="lab-board-row" onClick={i.open}>
              <span className="lab-board-top"><strong>№ {i.number} · {i.clinic}</strong><span className={`supplier-badge lab-when is-${when(i)}`}>{tr(when(i))}</span></span>
              <span className="lab-board-work">{i.work}</span>
            </button>
          </li>
        ))}
      </ul>
      {!all && list.length > SHOWN + 1 && <button type="button" className="btn" onClick={() => setAll(true)}>{tr('more', { n: list.length - SHOWN })}</button>}
    </section>
  )
}

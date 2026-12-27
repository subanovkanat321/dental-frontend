import type { ReactNode } from 'react'

import { LabIcon } from './LabIcon'
import { initials, nameTone } from './labName'

export type Person = {
  key: string
  href: string
  name: string
  badge?: ReactNode
  /** Чем занят: «2 в работе · 1 готово» */
  about: ReactNode
  /** Деньги справа: сумма и чья она — «долг», «к выплате» */
  sum?: { som: string; label: string; owed?: boolean }
}

export function LabAvatar({ name }: { name: string }) {
  return <span className={`lab-ava is-t${nameTone(name)}`} aria-hidden="true">{initials(name)}</span>
}

/** Клиники и техники — ровными строками: кто, что сейчас в работе, сколько денег. Нажали — его страница. */
export function LabPeople({ people }: { people: Person[] }) {
  return (
    <ul className="lab-people">
      {people.map((p) => (
        <li key={p.key}>
          <a className="lab-person" href={p.href}>
            <LabAvatar name={p.name} />
            <span className="lab-person-text"><span className="lab-person-name"><strong>{p.name}</strong>{p.badge}</span><small>{p.about}</small></span>
            {p.sum && <span className="lab-person-sum"><b className={p.sum.owed ? 'num is-owed' : 'num'}>{p.sum.som}</b><small>{p.sum.label}</small></span>}
            <LabIcon name="next" size={18} />
          </a>
        </li>
      ))}
    </ul>
  )
}

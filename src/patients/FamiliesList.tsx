import { useState } from 'react'

import type { Schemas } from '../api/client'
import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { rowOpen } from '../lib/rowClick'
import { shortDate, somText } from '../lib/time'
import type { BookPreset } from './ComebackTab'
import { firstName, peopleText, useFamilyOverview, useFamilyRows, type FamilyRow } from './family'
import { roleText } from './familyRoles'
import { FamilySheet } from './FamilyView'
import './family.css'

/**
 * «Пациенты → Все → 👨‍👩‍👧 Семьи»: семьи клиники строками — название, кто в семье, долг и аванс семьи (кому видны деньги),
 * ближайшая запись кого-то из семьи. Нажать строку — общая карточка семьи; имя — карточка этого человека.
 * Поиск сверху фильтрует по названию семьи и именам.
 */
export function FamiliesList({ query, me, money, onOpen, onBook }: {
  query: string
  me: Schemas['BookingViewsMe']
  money: boolean
  onOpen: (patientId: number) => void
  onBook?: (p: Schemas['PatientView'], preset?: BookPreset) => void
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const rows = useFamilyRows()
  if (rows.isPending) return <Loading />
  if (rows.error) return <p className="error">{rows.error.message}</p>
  const text = query.trim().toLowerCase()
  const shown = rows.data.filter((f) => !text || f.name?.toLowerCase().includes(text)
    || (f.members ?? []).some((m) => m.fullName?.toLowerCase().includes(text)))
  if (!shown.length) {
    return (
      <EmptyState fill title={text ? `Нет семей по «${query.trim()}»` : 'Семей пока нет'}>
        {text ? undefined : 'Свяжите родственников в карточке пациента — «＋ Семья» под именем.'}
      </EmptyState>
    )
  }
  return (
    <>
      <ul className="calm-list families-list" aria-label="Семьи">
        {shown.map((f) => <FamilyLine key={f.id} f={f} money={money} onFamily={() => setPicked(f.members?.[0]?.id ?? null)} onOpen={onOpen} />)}
      </ul>
      {picked != null && <WholeFamily memberId={picked} me={me} onClose={() => setPicked(null)} onOpenPatient={onOpen} onBook={onBook} />}
    </>
  )
}

/** Общая карточка семьи из списка: семью отдаёт сервер по любому её члену, которого сотрудник видит. */
function WholeFamily({ memberId, me, onClose, onOpenPatient, onBook }: {
  memberId: number
  me: Schemas['BookingViewsMe']
  onClose: () => void
  onOpenPatient: (id: number) => void
  onBook?: (p: Schemas['PatientView'], preset?: BookPreset) => void
}) {
  const family = useFamilyOverview(memberId)
  if (!family.data) return family.error ? <p className="error" role="alert">{family.error.message}</p> : null
  return <FamilySheet whole patient={{ id: memberId }} me={me} family={family.data} canEdit onClose={onClose} onOpenPatient={onOpenPatient} onBook={onBook} />
}

function FamilyLine({ f, money, onFamily, onOpen }: { f: FamilyRow; money: boolean; onFamily: () => void; onOpen: (patientId: number) => void }) {
  const members = f.members ?? []
  return (
    <li {...rowOpen(onFamily, 'calm-row family-list-row')}>
      <span className="calm-main">
        <span className="calm-title">
          <button type="button" className="row-link calm-name" onClick={onFamily}>{f.name}</button>
          <span className="hint"> · {peopleText(members.length)}</span>
        </span>
        <span className="calm-sub family-row-members">
          {members.map((m, i) => (
            <span key={m.id}>{i ? ', ' : ''}{m.role ? `${roleText(m.role, members)} ` : ''}<button type="button" className="link" onClick={(e) => { e.stopPropagation(); onOpen(m.id) }}>{firstName(m.fullName)}</button></span>
          ))}
        </span>
      </span>
      <span className="calm-meta">
        {money && ((f.debtSom ?? 0) > 0 || (f.advanceSom ?? 0) > 0) && (
          <span className="family-row-money">
            {(f.debtSom ?? 0) > 0 && <span className="num tone-bad">долг {somText(f.debtSom!)}</span>}
            {(f.debtSom ?? 0) > 0 && (f.advanceSom ?? 0) > 0 && ' · '}
            {(f.advanceSom ?? 0) > 0 && <span className="num tone-ok">аванс {somText(f.advanceSom!)}</span>}
          </span>
        )}
        {f.next?.startAt
          ? <span className="calm-meta-strong">{f.next.patient}: {shortDate(f.next.startAt, true)}</span>
          : <span className="hint">никто не записан</span>}
      </span>
    </li>
  )
}

import { EmptyState } from '../layout/EmptyState'
import { Loading } from '../layout/Loading'
import { rowOpen } from '../lib/rowClick'
import { shortDate, somText } from '../lib/time'
import { firstName, peopleText, useFamilyRows, type FamilyRow } from './family'
import './family.css'

/**
 * «Пациенты → Все → 👨‍👩‍👧 Семьи»: семьи клиники строками — название, кто в семье, долг и аванс семьи (кому видны деньги),
 * ближайшая запись кого-то из семьи. Нажать строку — карточка того, кто записан (или первого в семье); имя — его карточка.
 * Поиск сверху фильтрует по названию семьи и именам.
 */
export function FamiliesList({ query, money, onOpen }: { query: string; money: boolean; onOpen: (patientId: number) => void }) {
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
    <ul className="calm-list families-list" aria-label="Семьи">
      {shown.map((f) => <FamilyLine key={f.id} f={f} money={money} onOpen={onOpen} />)}
    </ul>
  )
}

function FamilyLine({ f, money, onOpen }: { f: FamilyRow; money: boolean; onOpen: (patientId: number) => void }) {
  const members = f.members ?? []
  const lead = f.next?.patientId ?? members[0]?.id
  const open = () => lead != null && onOpen(lead)
  return (
    <li {...rowOpen(open, 'calm-row family-list-row')}>
      <span className="calm-main">
        <span className="calm-title">
          <button type="button" className="row-link calm-name" onClick={open}>{f.name}</button>
          <span className="hint"> · {peopleText(members.length)}</span>
        </span>
        <span className="calm-sub family-row-members">
          {members.map((m, i) => (
            <span key={m.id}>{i ? ', ' : ''}<button type="button" className="link" onClick={(e) => { e.stopPropagation(); onOpen(m.id) }}>{firstName(m.fullName)}</button></span>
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

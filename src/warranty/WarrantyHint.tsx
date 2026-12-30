import { useWarranties } from './api'
import { dayText, workTitle } from './text'
import './warranty.css'

/**
 * Строка в новой записи: у пациента есть действующая гарантия — случай может быть гарантийным, и регистратор видит это до того,
 * как назвать цену. В карточке приёма строки нет (владелец 2026-12-30: «чтобы не было много инфо») — гарантии в медкарте и в
 * карточке пациента. Нет действующих или карточка пациента закрыта (403) — строки нет.
 */
export function WarrantyHint({ patientId }: { patientId: number | null | undefined }) {
  const list = useWarranties(patientId)
  const active = (list.data ?? []).filter((w) => w.status === 'ACTIVE')
  if (!active.length) return null
  const first = active[0]!
  const more = active.length - 1
  return (
    <p className="warranty-hint" role="note">
      <span className="warranty-hint-ico" aria-hidden="true">🛡</span>
      <span>Действует гарантия: <b>{workTitle(first)}</b> — до {dayText(first.endsOn)}{more > 0 ? ` и ещё ${more}` : ''}.</span>
    </p>
  )
}

/**
 * Строка в «Зуб крупно» (медкарта): работа на этом зубе ещё на гарантии — врач видит это, пока смотрит зуб с пациентом.
 * Гарантии без зуба (чистка, отбеливание) сюда не попадают — они в карточке пациента.
 */
export function ToothWarrantyLine({ patientId, tooth }: { patientId: number; tooth: number }) {
  const list = useWarranties(patientId)
  const mine = (list.data ?? []).filter((w) => w.status === 'ACTIVE' && w.tooth === tooth)
  if (!mine.length) return null
  return (
    <p className="warranty-hint" role="note">
      <span className="warranty-hint-ico" aria-hidden="true">🛡</span>
      <span>На гарантии: {mine.map((w) => `${w.serviceName} — до ${dayText(w.endsOn)}`).join('; ')}</span>
    </p>
  )
}

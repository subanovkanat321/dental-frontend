import { useEffect, useRef, type ReactNode } from 'react'

import type { Schemas } from '../api/client'
import { debtLine, seesPatientDebts, usePatientDebts } from '../lib/debt'
import { otherDebts } from '../lib/debtSpread'
import { somText } from '../lib/time'
import './paidNotice.css'

type Me = Schemas['BookingViewsMe']
type Appointment = Schemas['AppointmentView']
type Method = NonNullable<Schemas['AppointmentControllerPayment']['method']>

/**
 * Что только что приняли: держит карточка приёма (блок оплаты после ответа сервера пересоздаётся), показывает
 * {@link PaidNotice}. Только на экране: ни в адрес, ни в localStorage не попадает.
 */
export type PaidNote = {
  /** Приём, по которому приняли деньги */
  id: number
  /** Оплачено по приёму после этого платежа (ответ сервера): сумма изменилась — подтверждение устарело, его не показываем */
  paidSom: number
  /** Сколько приняли сейчас — всего, вместе с долгами по другим визитам */
  amountSom: number
  /** Чем заплатили: один способ или части «разными способами» */
  parts: { method: Method; amountSom: number }[]
  /** Платёж отмечен как прошедший через MKassa */
  via?: 'MKASSA'
  /** Из принятого — в долги по другим визитам */
  othersSom: number
}

/** Способ оплаты с заглавной — отдельной строкой под суммой. */
const METHOD_TITLE: Record<Method, string> = { CASH: 'Наличные', TRANSFER: 'Перевод', CARD: 'Карта', ADVANCE: 'С аванса' }
const METHOD_PART: Record<Method, string> = { CASH: 'наличные', TRANSFER: 'перевод', CARD: 'карта', ADVANCE: 'с аванса' }

/** «Наличные» или «наличные 2 000 сом + перевод 4 000 сом»; через MKassa — с припиской. */
function howText(note: PaidNote): string {
  const via = note.via === 'MKASSA' ? ' · MKassa' : ''
  if (note.parts.length === 1) return METHOD_TITLE[note.parts[0]!.method] + via
  return note.parts.map((p) => `${METHOD_PART[p.method]} ${somText(p.amountSom)}`).join(' + ') + via
}

/**
 * «Оплата принята» — крупно, сразу после оплаты или доплаты в карточке приёма (2027-01-01): сколько приняли, чем и что
 * осталось. Тот, кто стоит у кассы, видит с одного взгляда, что платёж записан, и может назвать пациенту остаток.
 * Стоит на месте строки «✅ Оплачено …», пока карточка открыта: закрыли и открыли снова — обычная строка.
 * Суммы — из ответа сервера: здесь их только показываем.
 */
export function PaidNotice({ note, a, me, children }: {
  note: PaidNote
  a: Appointment
  me: Me
  /** Справа в строке заголовка — «Изменить оплату» (ошиблись суммой или способом) */
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  // Форма оплаты была длиннее: после неё подтверждение могло остаться выше экрана
  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  const debt = debtLine(a)
  // Долг по другим визитам — тем, кому сервер его отдаёт; пока список перечитывается после оплаты, прежнюю сумму не показываем
  const debts = usePatientDebts(a.patient?.id, seesPatientDebts(me))
  const otherLeft = debts.isFetching ? 0 : otherDebts(debts.data, a.id).reduce((sum, d) => sum + d.debtSom, 0)
  return (
    <div ref={box} className="paid-notice" role="status" aria-label="Оплата принята">
      <div className="paid-notice-head">
        <p className="paid-notice-title">
          <svg className="paid-notice-mark" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="12" />
            <path d="M6.8 12.4l3.4 3.4 7-7.2" />
          </svg>
          Оплата принята
        </p>
        {children}
      </div>
      <p className="paid-notice-sum num">{somText(note.amountSom)}</p>
      <p className="paid-notice-how">{howText(note)}</p>
      {note.othersSom > 0 && (
        <p className="paid-notice-part">из них <span className="num">{somText(note.othersSom)}</span> — долг по другим визитам</p>
      )}
      <p className={`paid-notice-rest${debt ? ` is-${debt.tone}` : ''}`}>{debt ? debt.text : 'Оплачено полностью'}</p>
      {otherLeft > 0 && <p className="paid-notice-part">Ещё долг по другим визитам: <span className="num">{somText(otherLeft)}</span></p>}
    </div>
  )
}

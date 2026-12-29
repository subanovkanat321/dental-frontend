import { useState } from 'react'

import { Fold } from '../layout/Fold'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { RowMenu, type MenuItem } from '../patients/CalmList'
import { canPrint, docDate } from '../print/paper'
import { useWarranties, useWarrantyActions, type Warranty } from './api'
import { ClaimSheet, VoidSheet, type VisitChoice } from './WarrantySheets'
import { WarrantyTalon } from './WarrantyTalon'
import { dayText, endsSoon, leftText, termText } from './text'
import './warranty.css'

/**
 * Блок «Гарантии» в карточке пациента: на какие работы клиника дала гарантию и до какого числа. Сами гарантии выдаёт
 * сервер, когда приём с услугой со сроком («Услуги и цены» → услуга → «Гарантия») отметили «Состоялся»; здесь —
 * «Обратился по гарантии», «🖨 Талон», а руководителю и врачу работы — «Аннулировать» и «Вернуть» (права отдаёт сервер:
 * canVoid, canRestore, canDelete). Действующие — на виду, истёкшие и аннулированные — свёрнуты. Гарантий нет — блока нет.
 */
export function PatientWarranties({ patient, visits }: {
  patient: { id: number; fullName?: string | null }
  /** Приёмы пациента — чтобы связать обращение с приёмом, на котором его разобрали */
  visits?: VisitChoice[]
}) {
  const list = useWarranties(patient.id)
  const { restore, removeClaim } = useWarrantyActions(patient.id)
  const [claimOf, setClaimOf] = useState<Warranty | null>(null)
  const [voidOf, setVoidOf] = useState<Warranty | null>(null)
  const [talon, setTalon] = useState(false)
  const all = list.data ?? []
  if (!all.length) return null
  const active = all.filter((w) => w.status === 'ACTIVE')
  const past = all.filter((w) => w.status !== 'ACTIVE')
  const error = restore.error ?? removeClaim.error
  const row = (w: Warranty) => (
    <WarrantyRow key={w.id} w={w} onClaim={() => setClaimOf(w)} onVoid={() => setVoidOf(w)}
      onRestore={() => void ask('Вернуть гарантию? Она снова будет действовать до своего срока.', { ok: 'Вернуть' })
        .then((ok) => ok && restore.mutate(w.id))}
      onDeleteClaim={(claimId) => void ask('Удалить запись об обращении?').then((ok) => ok && removeClaim.mutate({ id: w.id, claimId }))} />
  )
  return (
    <section className="patient-warranty" aria-label="Гарантии пациента">
      {active.length > 0 && (
        <>
          <div className="patient-warranty-head">
            <h3>Гарантии <span className="hint">{active.length} {plural(active.length, 'действует', 'действуют', 'действуют')}</span></h3>
            {/* Печать — только в браузере компьютера (в Telegram окна печати нет) */}
            {canPrint() && <button type="button" className="btn small" onClick={() => setTalon(true)}>🖨 Талон</button>}
          </div>
          <ul className="warranty-list">{active.map(row)}</ul>
        </>
      )}
      {past.length > 0 && (
        <Fold title={active.length ? 'Истёкшие и аннулированные' : 'Гарантии'} meta={active.length ? past.length : `действующих нет · прошлых ${past.length}`}
          label="Истёкшие и аннулированные гарантии">
          <ul className="warranty-list">{past.map(row)}</ul>
        </Fold>
      )}
      {error && <p className="error" role="alert">{error.message}</p>}
      {claimOf && <ClaimSheet patientId={patient.id} warranty={claimOf} visits={visits} onClose={() => setClaimOf(null)} />}
      {voidOf && <VoidSheet patientId={patient.id} warranty={voidOf} onClose={() => setVoidOf(null)} />}
      {talon && <WarrantyTalon patientName={patient.fullName ?? ''} warranties={active} onClose={() => setTalon(false)} />}
    </section>
  )
}

/**
 * Одна гарантия: работа и зуб, справа — «до 12.03.2027» (зелёным; меньше месяца — жёлтым; истекла и аннулирована —
 * серым), ниже — когда и кто делал, обращения и действия. Цвет слева повторяет состояние, как у работ лаборатории.
 */
function WarrantyRow({ w, onClaim, onVoid, onRestore, onDeleteClaim }: {
  w: Warranty; onClaim: () => void; onVoid: () => void; onRestore: () => void; onDeleteClaim: (claimId: number) => void
}) {
  const items: MenuItem[] = [
    ...(w.canVoid ? [{ label: 'Аннулировать гарантию…', tone: 'bad' as const, hint: 'с причиной; можно вернуть', onSelect: onVoid }] : []),
    ...(w.canRestore ? [{ label: 'Вернуть гарантию', hint: 'снова действует до своего срока', onSelect: onRestore }] : []),
  ]
  const tone = w.status === 'ACTIVE' ? (endsSoon(w) ? 'soon' : 'ok') : w.status === 'VOID' ? 'void' : 'expired'
  return (
    <li className="warranty-row" data-tone={tone}>
      <div className="warranty-row-head">
        <p className="warranty-work"><strong>{w.serviceName}</strong>{w.tooth != null && <span className="nowrap"> · зуб {w.tooth}</span>}</p>
        <span className="warranty-badge">
          {w.status === 'ACTIVE' ? `до ${dayText(w.endsOn)}` : w.status === 'VOID' ? 'аннулирована' : `истекла ${dayText(w.endsOn)}`}
        </span>
        {items.length > 0 && <RowMenu label={`Действия с гарантией: ${w.serviceName}`} items={items} />}
      </div>
      <p className="warranty-meta">
        {w.status === 'ACTIVE' && <><b>{leftText(w.daysLeft ?? 0)}</b> · </>}
        работа {dayText(w.startsOn)}{w.doctorName ? ` · ${w.doctorName}` : ''} · <span className="nowrap">гарантия {termText(w.months)}</span>
      </p>
      {w.status === 'VOID' && (
        <p className="warranty-meta">
          Причина: {w.voidReason}{w.voidedAt ? ` · ${docDate(w.voidedAt)}` : ''}{w.voidedBy ? ` · ${w.voidedBy}` : ''}
        </p>
      )}
      {w.claims.length > 0 && (
        <ul className="warranty-claims" aria-label="Обращения по гарантии">
          {w.claims.map((c) => (
            <li key={c.id}>
              <span><b className="nowrap">{dayText(c.claimedOn)}</b> — обратился по гарантии{c.note ? `: ${c.note}` : ''}
                {c.by && <span className="hint small"> · {c.by}</span>}</span>
              {c.canDelete && (
                <button type="button" className="link small" aria-label={`Удалить обращение от ${dayText(c.claimedOn)}`}
                  onClick={() => onDeleteClaim(c.id)}>Удалить</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {w.status === 'ACTIVE' && <button type="button" className="link warranty-claim-btn" onClick={onClaim}>＋ Обратился по гарантии</button>}
    </li>
  )
}

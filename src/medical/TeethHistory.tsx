import { useState } from 'react'

import { shortDate } from '../lib/time'
import { useTeethHistory } from './teethHistory'
import { ToothHistoryPanel } from './ToothHistory'
import { visitToothText } from './toothStates'
import './visitHistory.css'

/**
 * «История по визитам» — своя вкладка медкарты (раньше пряталась под картой зубов, владелец 2026-12-09: «трудно найти
 * и чуть неудобно»). Приём — карточкой: дата и врач крупно, зубы — каждый своей строкой; нажали на зуб — тут же вся его
 * история (как «История зуба» на карте). Много зубов — фильтр «только этот зуб».
 */
export function TeethHistory({ patientId, phone }: { patientId: number; phone?: string | null }) {
  const history = useTeethHistory(patientId)
  const [only, setOnly] = useState<number | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  if (history.isPending) return <p className="hint">Загружаем историю…</p>
  if (history.error) return <p className="error" role="alert">{history.error.message}</p>
  const visits = history.data ?? []
  if (!visits.length) {
    return (
      <section className="card-block" aria-label="История по визитам">
        <h2>История по визитам</h2>
        <p className="hint">Пока пусто. Отметьте зубы в карточке приёма («Зубы этого приёма») — здесь появится, когда, кто и что сделал.</p>
      </section>
    )
  }
  const numbers = [...new Set(visits.flatMap((v) => (v.teeth ?? []).map((t) => t.number!)))].sort((a, b) => a - b)
  const shown = only == null ? visits : visits.filter((v) => (v.teeth ?? []).some((t) => t.number === only))
  return (
    <section className="card-block visit-history" aria-label="История по визитам">
      <h2>История по визитам</h2>
      {numbers.length > 1 && (
        <div className="chips-pick visit-history-filter" role="group" aria-label="Показать зуб">
          <button type="button" className="chip" aria-pressed={only == null} onClick={() => setOnly(null)}>Все зубы</button>
          {numbers.map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={only === n} onClick={() => setOnly(only === n ? null : n)}>{n}</button>
          ))}
        </div>
      )}
      <ul className="visit-history-list">
        {shown.map((v) => (
          <li key={v.appointmentId} className="visit-history-item">
            <div className="visit-history-head">
              <strong>{v.startAt ? shortDate(v.startAt) : ''}</strong>
              {v.doctorName && <span className="hint">{v.doctorName}</span>}
            </div>
            <div className="visit-history-teeth">
              {(v.teeth ?? []).filter((t) => only == null || t.number === only).map((t) => {
                const key = `${v.appointmentId}-${t.number}`
                return (
                  <div key={key}>
                    <button type="button" className="visit-history-tooth" aria-expanded={open === key}
                      onClick={() => setOpen(open === key ? null : key)}>{visitToothText(t)}</button>
                    {open === key && <ToothHistoryPanel patientId={patientId} number={t.number!} phone={phone} />}
                  </div>
                )
              })}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap } from '../api/client'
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
  // Состоявшиеся приёмы без записи по зубам (чистка, консультация): без них «лечение» выглядело неполным рядом с «Визитами».
  // Тот же ключ, что у карточки пациента, — второго запроса обычно нет
  const card = useQuery({
    queryKey: ['patient-card', patientId],
    queryFn: () => unwrap(api.GET('/api/appointments/by-patient/{patientId}', { params: { path: { patientId } } })),
  })
  const [only, setOnly] = useState<number | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  if (history.isPending) return <p className="hint">Загружаем историю…</p>
  if (history.error) return <p className="error" role="alert">{history.error.message}</p>
  const marked = history.data ?? []
  const withTeeth = new Set(marked.map((v) => v.appointmentId))
  const bare = (card.data?.past ?? []).filter((a) => a.status === 'DONE' && !withTeeth.has(a.id))
  const visits = [...marked.map((v) => ({ ...v, bare: false, label: '' })),
    ...bare.map((a) => ({ appointmentId: a.id, startAt: a.startAt, doctorName: undefined, teeth: [], bare: true, label: a.serviceName ?? 'Приём' }))]
    .sort((a, b) => (b.startAt ?? '').localeCompare(a.startAt ?? ''))
  if (!visits.length) {
    return (
      <section className="card-block" aria-label="Лечение зубов по визитам">
        <h2>Лечение зубов по визитам</h2>
        <p className="hint">Пока пусто. Отметьте зубы в карточке приёма («Зубы этого приёма») — здесь появится, когда, кто и что сделал.</p>
      </section>
    )
  }
  const numbers = [...new Set(visits.flatMap((v) => (v.teeth ?? []).map((t) => t.number!)))].sort((a, b) => a - b)
  const shown = only == null ? visits : visits.filter((v) => (v.teeth ?? []).some((t) => t.number === only))
  return (
    <section className="card-block visit-history" aria-label="Лечение зубов по визитам">
      <h2>Лечение зубов по визитам</h2>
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
            {v.bare && <p className="hint">{v.label} · без привязки к зубу — врач не отметил зубы</p>}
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

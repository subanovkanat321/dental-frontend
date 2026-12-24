import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type Schemas } from '../api/client'
import { shortDate } from '../lib/time'
import { offerText } from '../schedule/continueText'
import { applyUpdatedAppointment, sendAppointmentAction } from '../schedule/useAppointmentAction'
import './expensivePlans.css'

type Gap = Schemas['CardChecksRow']['gaps'][number]

const GAP_TEXT: Record<Gap, string> = { NOTE: 'нет заметки', DIAGNOSIS: 'нет диагноза', CONSENT: 'нет договора', SERVICE: 'не выбрана услуга', TEETH: 'не отмечены зубы', ORDER: 'нет наряда в лабораторию' }

// Сверху «Аналитики» — коротко: пять приёмов, остальное по кнопке
const SHOWN = 5

const visitsWord = (n: number) => {
  const d = n % 10
  const dd = n % 100
  return d === 1 && dd !== 11 ? 'приём' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'приёма' : 'приёмов'
}

/** Повторный приём без услуги: «🔁 Продолжение: Лечение каналов · 36» — отметить прямо из списка, приём из него уйдёт. */
function ContinueVisit({ appointmentId, offer }: { appointmentId: number; offer: Schemas['ContinuationOffer'] }) {
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: () => sendAppointmentAction(appointmentId, { kind: 'continueLine', body: { lineId: offer.lineId } }),
    onSuccess: (updated) => { applyUpdatedAppointment(client, updated); return client.invalidateQueries({ queryKey: ['reports', 'card-check'] }) },
  })
  return (
    <span className="card-check-continue">
      <button type="button" className="btn small" disabled={save.isPending} onClick={() => save.mutate()}>
        <span aria-hidden="true">🔁 </span>Продолжение: {offerText(offer)}</button>
      <span className="hint small">начали {shortDate(offer.startedAt)} · цена 0 сом</span>
      {save.error && <span className="error small" role="alert">{save.error.message}</span>}
    </span>
  )
}

/**
 * «Проверка карт» в «Аналитике» (бэклог, «Отчёты руководителю»): состоявшиеся приёмы за период, где в медкарте не
 * хватает услуги, отмеченных зубов (если услуга про зуб: осмотру и консультации зуб не нужен), диагноза (если заметка
 * разделами) или договора (если клиника их подписывает), — дописать, пока помнят приём. Заметку не требуем: врачи
 * их почти не пишут. Права — сервер: руководитель всех, врач свои; регистратуре и ассистенту — 403, плитки нет. Всё
 * дописано — плитки тоже нет: тут только список дел.
 */
export function CardCheckTile({ from, to, label, doctorId, onOpenPatient }: {
  from: string
  to: string
  label: string
  doctorId: number | null
  onOpenPatient?: (patientId: number) => void
}) {
  const [all, setAll] = useState(false)
  const data = useQuery({
    queryKey: ['reports', 'card-check', from, to, doctorId],
    queryFn: () => unwrap(api.GET('/api/reports/card-check', { params: { query: { from, to, doctorId: doctorId ?? undefined, limit: 100 } } })),
    retry: false,
  })
  const r = data.data
  if (!r || r.total === 0) return null
  const rows = all ? r.rows : r.rows.slice(0, SHOWN)
  const counts: [Gap, number][] = [['SERVICE', r.noService], ['TEETH', r.noTeeth], ['ORDER', r.noOrder], ['DIAGNOSIS', r.noDiagnosis], ['CONSENT', r.noConsent]]
  return (
    <section className="card-block chart card-check" id="card-check" aria-label="Проверка карт">
      <h2>Проверка карт {label}</h2>
      <p className="chart-headline"><b className="num">{r.total}</b> {visitsWord(r.total)} из <span className="num">{r.visits}</span> не дописаны
        {counts.filter(([g, n]) => r.checks.includes(g) && n > 0).map(([g, n]) => <span key={g} className="hint"> · {GAP_TEXT[g]} — {n}</span>)}</p>
      <ul className="plain-list expensive-plans" aria-label="Приёмы, где не хватает записей">
        {rows.map((v) => (
          <li key={v.appointmentId}>
            <span>{onOpenPatient
              ? <button type="button" className="link" onClick={() => onOpenPatient(v.patientId)}>{v.patient}</button>
              : v.patient}</span>
            <span className="ep-quiet">{v.gaps.map((g) => GAP_TEXT[g]).join(', ')}</span>
            <span className="ep-meta">{shortDate(v.startAt, true)} · {v.doctor}</span>
            {v.continuation && <ContinueVisit appointmentId={v.appointmentId} offer={v.continuation} />}
          </li>
        ))}
      </ul>
      {r.rows.length > SHOWN && (
        <button type="button" className="btn ghost small" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все ${r.rows.length}`}</button>
      )}
      <p className="hint small">Пришёл долечить начатое — «Продолжение»: цена 0, второй раз не посчитается. Остальное — в карточке приёма, договор — в карточке пациента.
        {!r.checks.includes('DIAGNOSIS') && <> Диагноз проверяем, когда заметка ведётся разделами — <a href="#/settings/visits/visit-templates">«Шаблоны приёма»</a>.</>}</p>
    </section>
  )
}

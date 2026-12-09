import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { api, unwrap, type ApiError, type Schemas } from '../api/client'
import { DateInput } from '../layout/DateInput'
import { addDays, todayIn } from '../lib/time'
import { PrintSheet } from './PrintSheet'
import { docDate } from './paper'
import { prescriptionLine } from '../schedule/prescriptions'

type Extract = Schemas['MedicalExtractsExtract']

/** '1990-05-04' → «04.05.1990». */
function day(d: string): string {
  const [y, m, dd] = d.split('-')
  return `${dd}.${m}.${y}`
}

/** Частые периоды выписки: страховой обычно нужен год, другой клинике — всё лечение за несколько лет */
const PERIODS: [number, string][] = [[182, 'Полгода'], [365, 'Год'], [365 * 3, '3 года']]

/**
 * «🖨 Выписка» в медкарте (бэкенд MedicalExtracts): период (по умолчанию — год), «Распечатать» — лист с шапкой клиники.
 * Сервер проверяет права (как у медкарты) и пишет каждую выписку в журнал клиники, поэтому запрос — только по кнопке.
 */
export function MedicalExtractButton({ patientId }: { patientId: number }) {
  const today = todayIn()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(() => addDays(today, -365))
  const [to, setTo] = useState(today)
  const [sheet, setSheet] = useState<Extract | null>(null)
  const make = useMutation<Extract, ApiError, void>({
    mutationFn: () => unwrap(api.POST('/api/patients/{patientId}/medical-extract', { params: { path: { patientId } }, body: { from, to } })),
    onSuccess: (x) => {
      setSheet(x)
      setOpen(false)
    },
  })
  return (
    <>
      <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>🖨 Выписка</button>
      {open && (
        <form className="extract-form" aria-label="Выписка из медкарты" onSubmit={(e) => { e.preventDefault(); make.mutate() }}>
          {/* Частые периоды — одним нажатием, без двух календарей */}
          <div className="chips-pick" role="group" aria-label="Период">
            {PERIODS.map(([days, title]) => {
              const start = addDays(today, -days)
              return <button key={days} type="button" className="chip" aria-pressed={from === start && to === today}
                onClick={() => { setFrom(start); setTo(today) }}>{title}</button>
            })}
          </div>
          <label className="field"><span>С</span>
            <DateInput aria-label="С какого дня" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="field"><span>По</span>
            <DateInput aria-label="По какой день" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
          <button type="submit" className="btn primary" disabled={make.isPending}>🖨 Распечатать</button>
          {make.error && <p className="error" role="alert">{make.error.message}</p>}
        </form>
      )}
      {sheet && (
        <PrintSheet title="Выписка из медкарты" onClose={() => setSheet(null)}>
          {() => <MedicalExtractPaper x={sheet} />}
        </PrintSheet>
      )}
    </>
  )
}

/** Сам лист: пациент, период, важное из анкеты, диагнозы, приёмы (заметка, услуги с зубами, назначения), подпись врача. */
export function MedicalExtractPaper({ x }: { x: Extract }) {
  return (
    <>
      <h1>Выписка из медицинской карты</h1>
      <dl>
        <dt>Пациент</dt><dd>{x.patientName}</dd>
        {x.birthDate && <><dt>Дата рождения</dt><dd>{day(x.birthDate)}</dd></>}
        <dt>Период</dt><dd>{day(x.from)} — {day(x.to)}</dd>
      </dl>
      <h2 className="extract-h">Аллергии и важное</h2>
      <p>{x.alerts.length ? x.alerts.join('; ') : 'Не отмечено'}</p>
      <h2 className="extract-h">Диагнозы</h2>
      {x.diagnoses.length === 0 ? <p>Нет за период</p> : (
        <ul className="extract-list">
          {x.diagnoses.map((d, i) => (
            <li key={i}>{day(d.on)} — {d.code ? `${d.code}${d.title ? ` ${d.title}` : ''}${d.tooth ? `, зуб ${d.tooth}` : ''}` : d.text}</li>
          ))}
        </ul>
      )}
      <h2 className="extract-h">Приёмы</h2>
      {x.visits.length === 0 ? <p>Нет за период</p> : x.visits.map((v) => (
        <section key={v.appointmentId} className="extract-visit">
          <h3>{docDate(v.startAt)}{v.doctorName ? ` · ${v.doctorName}` : ''}</h3>
          {v.services.length > 0 && (
            <p><b>Услуги:</b> {v.services.map((s) => `${s.name}${s.teeth.length ? ` (зуб ${s.teeth.join(', ')})` : ''}${s.qty > 1 ? ` × ${s.qty}` : ''}`).join('; ')}</p>
          )}
          {v.note && <p className="extract-note">{v.note}</p>}
          {v.prescriptions.length > 0 && (
            <p><b>Назначения:</b> {v.prescriptions.map((p) => prescriptionLine(p)).join('; ')}</p>
          )}
        </section>
      ))}
      <div className="doc-signs">
        <span>Врач{x.doctorName ? `: ${x.doctorName}` : ''}</span>
        <span>Подпись ____________</span>
      </div>
    </>
  )
}

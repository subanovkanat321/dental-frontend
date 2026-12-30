import { useState } from 'react'

import { RowMenu } from '../patients/CalmList'
import { ask } from '../lib/confirm'
import { plural } from '../lib/plural'
import { dayText } from '../warranty/text'
import { usePatientXrays, useXrayActions, type XrayExam } from './api'
import { doseText, examTitle } from './text'
import { XraySheet } from './XraySheet'
import './xray.css'

/** Сколько записей видно сразу: у пациента с имплантацией их десятки. */
const SHOWN = 5

/**
 * «Журнал рентгена» в медкарте, вкладка «Снимки»: сколько пациент получил за 12 месяцев и список записей. Приложение только
 * складывает — «много» или «мало» не пишет: это решает врач. Нет доступа к медкарте (403) — блока нет.
 */
export function PatientXrays({ patientId }: { patientId: number }) {
  const log = usePatientXrays(patientId)
  const { remove } = useXrayActions(patientId)
  const [adding, setAdding] = useState(false)
  const [edit, setEdit] = useState<XrayExam | null>(null)
  const [all, setAll] = useState(false)
  if (log.error?.status === 403 || log.isPending) return null
  if (log.error) return <section className="card-block" aria-label="Журнал рентгена"><p className="error" role="alert">{log.error.message}</p></section>
  const { exams, yearUsv, yearShots, yearEstimated, presets } = log.data
  const shown = all ? exams : exams.slice(0, SHOWN)
  const del = async (e: XrayExam) => {
    if (await ask('Удалить запись из журнала рентгена? Ошиблись в дозе или виде — её можно исправить.')) remove.mutate(e.id)
  }
  return (
    <section className="card-block patient-xrays" aria-label="Журнал рентгена">
      <div className="patient-xrays-head">
        <h2>Журнал рентгена</h2>
        <button type="button" className="btn" onClick={() => setAdding(true)}>Записать в журнал</button>
      </div>
      {exams.length === 0
        ? <p className="hint">Записей нет. Запишите снимок — Tish посчитает, сколько пациент получил за год.</p>
        : (
          <p className="xray-year">За 12 месяцев: <b className="num">{yearShots ? doseText(yearUsv, yearEstimated) : 'снимков не было'}</b>
            {yearShots > 0 && <span className="hint"> · {yearShots} {plural(yearShots, 'снимок', 'снимка', 'снимков')}</span>}</p>
        )}
      {exams.length > 0 && (
        <ul className="xray-list">
          {shown.map((e) => (
            <li key={e.id}>
              <div>
                <b>{examTitle(e)}</b>
                <span className="hint small">{[dayText(e.doneOn), e.outside && 'не у нас', e.device, e.createdName, e.note].filter(Boolean).join(' · ')}</span>
              </div>
              <span className="num xray-dose">{doseText(e.totalUsv, e.estimated)}</span>
              {e.canEdit && <RowMenu label={`Действия: ${examTitle(e)}`} items={[{ label: 'Исправить', onSelect: () => setEdit(e) }, { label: 'Удалить запись', tone: 'bad', onSelect: () => void del(e) }]} />}
            </li>
          ))}
        </ul>
      )}
      {exams.length > SHOWN && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все ${exams.length}`}</button>}
      {yearEstimated && <p className="hint small">«≈» — доза примерная, из справочника: в записи нет цифры из паспорта вашего аппарата.</p>}
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
      {edit && <XraySheet patientId={patientId} presets={presets} exam={edit} onClose={() => setEdit(null)} />}
      {adding && <XraySheet patientId={patientId} presets={presets} onClose={() => setAdding(false)} />}
    </section>
  )
}

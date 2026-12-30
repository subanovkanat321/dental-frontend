import { useState } from 'react'

import { usePatientXrays, useXrayActions, type XrayExam, type XrayKind } from './api'
import { doseText, examTitle, kindText } from './text'
import { XraySheet } from './XraySheet'
import './xray.css'

/** «Другого снимка» здесь нет: справочной дозы у него нет, её вписывают через «Изменить». */
const KINDS: XrayKind[] = ['INTRAORAL', 'PANORAMIC', 'CBCT', 'CEPH']

/** «В журнале: Прицельный · 3 сн. · ≈ 24 мкЗв · Изменить» — изменить может автор записи или руководитель. */
export function Recorded({ patientId, exam }: { patientId: number; exam: XrayExam }) {
  const [edit, setEdit] = useState(false)
  return (
    <span className="hint small xray-recorded">
      В журнале: {examTitle(exam)} · {doseText(exam.totalUsv, exam.estimated)}{exam.outside && ' · не у нас'}
      {exam.canEdit && <> · <button type="button" className="link" onClick={() => setEdit(true)}>Изменить</button></>}
      {edit && <XraySheet patientId={patientId} exam={exam} onClose={() => setEdit(false)} />}
    </span>
  )
}

/**
 * Рентген загрузили — в журнал он уже попал сам, вид угадал сервер (по подписи, услуге приёма и форме картинки). Здесь это
 * видно, и вид поправляют одним нажатием: у панорамы и КТ доза в разы больше.
 */
export function XrayLogged({ patientId, fileIds }: { patientId: number; fileIds: number[] }) {
  const log = usePatientXrays(patientId)
  const { file } = useXrayActions(patientId)
  const exam = log.data?.exams.find((e) => fileIds.some((id) => e.fileIds.includes(id)))
  if (!exam) return null
  const fix = (kind: XrayKind, outside: boolean) => file.mutate({ fileIds, kind, outside })
  return (
    <div className="xray-prompt" role="group" aria-label="Запись в журнале рентгена">
      <p role="status"><span className="tone-ok" aria-hidden="true">✓ </span><Recorded patientId={patientId} exam={exam} /></p>
      <div className="chips-pick" role="group" aria-label="Другой вид снимка">
        <span className="hint small">Это не так?</span>
        {KINDS.filter((k) => k !== exam.kind).map((k) => (
          <button key={k} type="button" className="chip" disabled={file.isPending} onClick={() => fix(k, exam.outside)}>{kindText(k)}</button>
        ))}
        {exam.kind !== 'OTHER' && (
          <button type="button" className="chip" aria-pressed={exam.outside} disabled={file.isPending} onClick={() => fix(exam.kind, !exam.outside)}>Сделан не у нас</button>
        )}
      </div>
      {file.error && <p className="error" role="alert">{Object.values(file.error.fieldErrors)[0] ?? file.error.message}</p>}
    </div>
  )
}

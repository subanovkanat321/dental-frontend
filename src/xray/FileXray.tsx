import { useState } from 'react'

import { usePatientXrays } from './api'
import { doseText } from './text'
import { XraySheet, type XrayFile } from './XraySheet'
import './xray.css'

/** Под рентгеном в медкарте: «В журнал рентгена», а если он уже там — его доза. Один снимок — одна запись. */
export function FileXray({ patientId, file }: { patientId: number; file: XrayFile }) {
  const log = usePatientXrays(patientId)
  const [open, setOpen] = useState(false)
  if (!log.data) return null
  const exam = log.data.exams.find((e) => e.fileId === file.id)
  if (exam) return <span className="hint small">В журнале · {doseText(exam.totalUsv, exam.estimated)}</span>
  return (
    <>
      <button type="button" className="link file-xray" onClick={() => setOpen(true)}>В журнал рентгена</button>
      {open && <XraySheet patientId={patientId} presets={log.data.presets} file={file} onClose={() => setOpen(false)} />}
    </>
  )
}

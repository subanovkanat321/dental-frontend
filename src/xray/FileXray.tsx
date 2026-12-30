import { useState } from 'react'

import { usePatientXrays } from './api'
import { Recorded, XrayPrompt } from './XrayPrompt'
import './xray.css'

/** Снимок из медкарты, который заносят в журнал: дата и подпись подставятся. */
type XrayFile = { id: number; takenOn?: string; caption?: string }

/** Под рентгеном в медкарте: «В журнал рентгена», а если он уже там — его доза и «Изменить». */
export function FileXray({ patientId, file }: { patientId: number; file: XrayFile }) {
  const log = usePatientXrays(patientId)
  const [open, setOpen] = useState(false)
  if (!log.data) return null
  const exam = log.data.exams.find((e) => e.fileIds.includes(file.id))
  if (exam) return <Recorded patientId={patientId} exam={exam} />
  if (open) return <XrayPrompt patientId={patientId} fileIds={[file.id]} takenOn={file.takenOn} caption={file.caption} onSkip={() => setOpen(false)} />
  return <button type="button" className="link file-xray" onClick={() => setOpen(true)}>В журнал рентгена</button>
}

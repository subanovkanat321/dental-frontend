import { usePatientXrays, useXrayActions } from './api'
import { Recorded } from './XrayLogged'
import './xray.css'

/**
 * Под рентгеном в медкарте — его запись в журнале. Новые снимки попадают туда сами; под старым (задним числом сами не пишем) —
 * «В журнал рентгена»: одно нажатие, вид угадает сервер, поправить — «Изменить».
 */
export function FileXray({ patientId, fileId }: { patientId: number; fileId: number }) {
  const log = usePatientXrays(patientId)
  const { file } = useXrayActions(patientId)
  if (!log.data) return null
  const exam = log.data.exams.find((e) => e.fileIds.includes(fileId))
  if (exam) return <Recorded patientId={patientId} exam={exam} />
  return (
    <>
      <button type="button" className="link file-xray" disabled={file.isPending} onClick={() => file.mutate({ fileIds: [fileId], outside: false })}>В журнал рентгена</button>
      {file.error && <span className="error small" role="alert">{file.error.message}</span>}
    </>
  )
}

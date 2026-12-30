import { useState } from 'react'

import { plural } from '../lib/plural'
import { todayIn } from '../lib/time'
import { usePatientXrays, useXrayActions, type XrayExam, type XrayKind } from './api'
import { doseText, examTitle, kindText, sameDay } from './text'
import { XraySheet, type XrayDraft } from './XraySheet'
import './xray.css'

/** «✓ В журнале: Прицельный · 3 сн. · ≈ 24 мкЗв · Изменить» — изменить может автор записи или руководитель. */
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
 * «Запишем в журнал рентгена — что за снимок?»: вид — одним нажатием, остальное подставится (день, подпись, доза и аппарат
 * прошлой записи этого вида). Вид сами не угадываем: у панорамы и КТ доза в разы больше. Несколько файлов — одна запись:
 * прицельных столько, сколько файлов, а у панорамы, ТРГ и КТ это картинки одного снимка — доза не удваивается. Если за этот день
 * запись уже есть, файл можно привязать к ней. «Другой снимок» — через форму: справочной дозы у него нет.
 */
export function XrayPrompt({ patientId, fileIds = [], takenOn, caption = '', shots, onSkip }: {
  patientId: number
  /** Снимки медкарты; пусто — запись без файла (снимок отмечен в услугах приёма) */
  fileIds?: number[]
  takenOn?: string
  caption?: string
  /** Сколько прицельных: по умолчанию — сколько файлов */
  shots?: number
  onSkip?: () => void
}) {
  const log = usePatientXrays(patientId)
  const { add, attach } = useXrayActions(patientId)
  const [outside, setOutside] = useState(false)
  const [form, setForm] = useState<XrayDraft | null>(null)
  const [savedId, setSavedId] = useState<number | null>(null)
  if (!log.data) return null
  const { exams, presets } = log.data
  const saved = exams.find((e) => e.id === savedId || (fileIds.length > 0 && fileIds.every((id) => e.fileIds.includes(id))))
  if (saved) return <p className="xray-prompt-done" role="status"><span className="tone-ok" aria-hidden="true">✓ </span><Recorded patientId={patientId} exam={saved} /></p>

  const today = todayIn()
  const doneOn = takenOn && takenOn <= today ? takenOn : today
  const pick = (kind: XrayKind) => {
    const preset = presets.find((p) => p.kind === kind)
    const draft: XrayDraft = {
      kind, doneOn, area: caption.slice(0, 100), shots: kind === 'INTRAORAL' ? Math.min(50, Math.max(1, shots ?? fileIds.length)) : 1, fileIds, outside,
    }
    if (preset?.doseUsv == null) { setForm(draft); return }
    // Снимок не у нас: доза и аппарат нашей клиники ни при чём — сервер возьмёт справочную
    add.mutate({ ...draft, ...(outside ? {} : { doseUsv: preset.doseUsv, device: preset.device }) }, {
      onSuccess: (data) => setSavedId(newest(data.exams)),
    })
  }
  const busy = add.isPending || attach.isPending
  const error = add.error ?? attach.error
  const count = fileIds.length
  return (
    <div className="xray-prompt" role="group" aria-label="Запись в журнал рентгена">
      <p><b>В журнал рентгена:</b> {count > 1 ? `что на ${count} ${plural(count, 'файле', 'файлах', 'файлах')}?` : 'что за снимок?'}</p>
      <div className="chips-pick" role="group" aria-label="Вид снимка">
        {presets.map((p) => <button key={p.kind} type="button" className="chip" disabled={busy} onClick={() => pick(p.kind)}>{kindText(p.kind)}</button>)}
      </div>
      {count > 0 && sameDay(exams, doneOn).map((e) => (
        <button key={e.id} type="button" className="link" disabled={busy} onClick={() => attach.mutate({ xrayId: e.id, fileIds })}>
          Уже записан: {examTitle(e)} — привязать к нему
        </button>
      ))}
      <div className="xray-prompt-foot">
        <label className="check"><input type="checkbox" checked={outside} onChange={(e) => setOutside(e.target.checked)} /> <span>Сделан не у нас</span></label>
        {onSkip && <button type="button" className="link" onClick={onSkip}>Не записывать</button>}
      </div>
      {error && <p className="error" role="alert">{Object.values(error.fieldErrors)[0] ?? error.message}</p>}
      {form && <XraySheet patientId={patientId} presets={presets} draft={form} onClose={() => setForm(null)} onSaved={(data) => setSavedId(newest(data.exams))} />}
    </div>
  )
}

const newest = (exams: XrayExam[]) => Math.max(...exams.map((e) => e.id))

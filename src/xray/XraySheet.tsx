import { useState, type FormEvent } from 'react'

import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { Sheet } from '../layout/Sheet'
import { todayIn } from '../lib/time'
import { usePatientXrays, useXrayActions, type NewExam, type PatientLog, type XrayExam, type XrayKind, type XrayPreset } from './api'
import { doseInput, doseText, parseDose } from './text'

/** Что уже известно о снимке: вид, день, подпись и файлы — остальное дописывают в форме. */
export type XrayDraft = Pick<NewExam, 'kind' | 'doneOn' | 'area' | 'shots' | 'fileIds' | 'outside'>

/**
 * Запись журнала рентгена формой: вид, день, что снимали, сколько снимков и доза одного. Новая — доза и аппарат подставляются:
 * те, что клиника записывала для этого вида в прошлый раз, а в первый — примерная из справочника. С `exam` — исправить запись.
 */
export function XraySheet({ patientId, presets: given, draft, exam, onClose, onSaved }: {
  patientId: number
  presets?: XrayPreset[]
  draft?: XrayDraft
  exam?: XrayExam
  onClose: () => void
  onSaved?: (log: PatientLog) => void
}) {
  const today = todayIn()
  const log = usePatientXrays(patientId, !given)
  const presets = given ?? log.data?.presets ?? []
  const presetOf = (k: XrayKind) => presets.find((p) => p.kind === k)
  const from = exam ?? draft
  const first = from?.kind ?? 'INTRAORAL'
  const [kind, setKind] = useState<XrayKind>(first)
  const [doneOn, setDoneOn] = useState(from?.doneOn ?? today)
  const [area, setArea] = useState(from?.area ?? '')
  const [shots, setShots] = useState(String(from?.shots ?? 1))
  const [outside, setOutside] = useState(Boolean(from?.outside))
  const [dose, setDose] = useState(exam ? doseInput(exam.doseUsv) : outside ? '' : doseInput(presetOf(first)?.doseUsv))
  const [device, setDevice] = useState(exam ? exam.device : outside ? '' : presetOf(first)?.device ?? '')
  const [note, setNote] = useState(exam?.note ?? '')
  const [local, setLocal] = useState<Record<string, string>>({})
  const { add, update } = useXrayActions(patientId)
  const save = exam ? update : add
  const title = exam ? 'Исправить запись журнала' : 'Записать в журнал рентгена'

  /** Доза и аппарат по виду; у снимка «не у нас» — пусто: аппарат не наш, сервер возьмёт справочную дозу. */
  const fill = (k: XrayKind, out: boolean) => {
    setDose(out ? '' : doseInput(presetOf(k)?.doseUsv))
    setDevice(out ? '' : presetOf(k)?.device ?? '')
    setLocal({})
    save.reset()
  }
  const pickKind = (k: XrayKind) => {
    setKind(k)
    fill(k, outside)
  }
  const preset = presetOf(kind)
  const usv = parseDose(dose)
  const count = Number(shots)
  const own = exam && exam.kind === kind && usv === exam.doseUsv
  const byList = outside && !dose.trim() && kind !== 'OTHER'
  const estimated = byList || (own ? exam.estimated : Boolean(preset?.estimated) && usv === preset?.doseUsv)
  const errors: Record<string, string> = { ...save.error?.fieldErrors, ...local }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const bad: Record<string, string> = {}
    if (usv == null && !byList) bad.doseUsv = dose.trim() ? 'Доза — числом, например 2,4' : 'Впишите дозу — она есть в паспорте или протоколе аппарата'
    if (!(count >= 1 && count <= 50)) bad.shots = 'Снимков — от 1 до 50'
    setLocal(bad)
    if (Object.keys(bad).length) return
    const body: NewExam = { kind, doneOn, area: area.trim(), shots: count, doseUsv: usv, device: device.trim(), note: note.trim(), outside }
    const done = { onSuccess: (data: PatientLog) => { onSaved?.(data); onClose() } }
    if (exam) update.mutate({ xrayId: exam.id, body }, done)
    else add.mutate({ ...body, fileIds: draft?.fileIds }, done)
  }
  const error = (key: string) => errors[key] && <p className="error">{errors[key]}</p>
  return (
    <Sheet label={title} title={title} onClose={onClose}>
      <form className="xray-form" onSubmit={submit}>
        <label className="field"><span>Вид снимка</span>
          <Select aria-label="Вид снимка" value={kind} onChange={(e) => pickKind(e.target.value as XrayKind)}>
            {presets.map((p) => <option key={p.kind} value={p.kind}>{p.title}</option>)}
          </Select></label>
        {error('kind')}
        <label className="field"><span>Что снимали</span>
          <input value={area} maxLength={100} placeholder="Зуб 36, верхняя челюсть…" onChange={(e) => setArea(e.target.value)} /></label>
        {error('area')}
        <div className="xray-form-row">
          <label className="field"><span>Когда</span>
            <DateInput aria-label="Когда" value={doneOn} max={today} onChange={(e) => e.target.value && setDoneOn(e.target.value)} /></label>
          <label className="field"><span>Сколько снимков</span>
            <input inputMode="numeric" value={shots} onChange={(e) => setShots(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
        </div>
        {error('doneOn')}{error('shots')}
        <div className="xray-form-row">
          <label className="field"><span>Доза одного, мкЗв</span>
            <input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value.slice(0, 8))} /></label>
          <label className="field"><span>Аппарат</span>
            <input value={device} maxLength={80} placeholder="Необязательно" onChange={(e) => setDevice(e.target.value)} /></label>
        </div>
        {error('doseUsv')}{error('device')}
        {usv != null && count > 1 && <p className="small">Всего за {count} сн.: <b className="num">{doseText(usv * count, estimated)}</b></p>}
        <p className="hint small">{estimated
          ? 'Доза примерная, из справочника. Точная — в паспорте или протоколе вашего аппарата: впишите один раз, дальше подставится.'
          : 'В следующий раз эта доза и аппарат подставятся сами.'}</p>
        <label className="check"><input type="checkbox" checked={outside} onChange={(e) => { setOutside(e.target.checked); fill(kind, e.target.checked) }} />
          <span>Сделан не у нас <span className="hint small">— в дозе пациента считается, в журнал клиники не идёт</span></span></label>
        <label className="field"><span>Заметка</span>
          <input value={note} maxLength={300} placeholder="Необязательно" onChange={(e) => setNote(e.target.value)} /></label>
        {error('note')}
        {save.error && !Object.keys(save.error.fieldErrors).length && <p className="error" role="alert">{save.error.message}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn primary" disabled={save.isPending}>{exam ? 'Сохранить' : 'Записать'}</button>
        </div>
      </form>
    </Sheet>
  )
}

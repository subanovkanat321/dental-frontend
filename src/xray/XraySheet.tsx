import { useState, type FormEvent } from 'react'

import { DateInput } from '../layout/DateInput'
import { Select } from '../layout/Select'
import { Sheet } from '../layout/Sheet'
import { todayIn } from '../lib/time'
import { useXrayActions, type XrayKind, type XrayPreset } from './api'
import { doseInput, doseText, parseDose } from './text'

/** Снимок из медкарты, который заносят в журнал: дата и подпись подставятся. */
export type XrayFile = { id: number; takenOn?: string; caption?: string }

/**
 * «Записать в журнал рентгена»: вид, день, что снимали, сколько снимков и доза одного. Доза и аппарат подставляются — те, что
 * записывали для этого вида в прошлый раз, а в первый — примерная из справочника.
 */
export function XraySheet({ patientId, presets, file, onClose }: { patientId: number; presets: XrayPreset[]; file?: XrayFile; onClose: () => void }) {
  const today = todayIn()
  const presetOf = (k: XrayKind) => presets.find((p) => p.kind === k)
  const [kind, setKind] = useState<XrayKind>('INTRAORAL')
  const [doneOn, setDoneOn] = useState(file?.takenOn && file.takenOn <= today ? file.takenOn : today)
  const [area, setArea] = useState((file?.caption ?? '').slice(0, 100))
  const [shots, setShots] = useState('1')
  const [dose, setDose] = useState(doseInput(presetOf('INTRAORAL')?.doseUsv))
  const [device, setDevice] = useState(presetOf('INTRAORAL')?.device ?? '')
  const [note, setNote] = useState('')
  const [local, setLocal] = useState<Record<string, string>>({})
  const { add } = useXrayActions(patientId)

  const pickKind = (k: XrayKind) => {
    setKind(k)
    setDose(doseInput(presetOf(k)?.doseUsv))
    setDevice(presetOf(k)?.device ?? '')
    setLocal({})
    add.reset()
  }
  const preset = presetOf(kind)
  const usv = parseDose(dose)
  const count = Number(shots)
  const estimated = Boolean(preset?.estimated) && usv === preset?.doseUsv
  const errors: Record<string, string> = { ...add.error?.fieldErrors, ...local }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const bad: Record<string, string> = {}
    if (usv == null) bad.doseUsv = dose.trim() ? 'Доза — числом, например 2,4' : 'Впишите дозу — она есть в паспорте или протоколе аппарата'
    if (!(count >= 1 && count <= 50)) bad.shots = 'Снимков — от 1 до 50'
    setLocal(bad)
    if (Object.keys(bad).length) return
    add.mutate({ kind, doneOn, area: area.trim(), shots: count, doseUsv: usv, device: device.trim(), note: note.trim(), fileId: file?.id }, { onSuccess: onClose })
  }
  const error = (key: string) => errors[key] && <p className="error">{errors[key]}</p>
  return (
    <Sheet label="Записать в журнал рентгена" title="Записать в журнал рентгена" onClose={onClose}>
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
        <label className="field"><span>Заметка</span>
          <input value={note} maxLength={300} placeholder="Необязательно" onChange={(e) => setNote(e.target.value)} /></label>
        {error('note')}
        {add.error && !Object.keys(add.error.fieldErrors).length && <p className="error" role="alert">{add.error.message}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn primary" disabled={add.isPending}>Записать</button>
        </div>
      </form>
    </Sheet>
  )
}

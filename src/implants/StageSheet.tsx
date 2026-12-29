import { useState, type FormEvent } from 'react'

import { DateInput } from '../layout/DateInput'
import { Sheet } from '../layout/Sheet'
import { haptic } from '../lib/telegram'
import { todayIn } from '../lib/time'
import { useImplantActions, type Implant, type ImplantLoss, type ImplantStage } from './api'
import { CROWNS, LOSS, STAGE_DONE } from './text'

/** «Раскрыли имплант», «Поставили коронку», «Имплант снят»: день (сегодня) и одна подробность — какая коронка или почему сняли. */
export function StageSheet({ patientId, implant, stage, onClose }: {
  patientId: number
  implant: Implant
  stage: Exclude<ImplantStage, 'PLACED'>
  onClose: () => void
}) {
  const today = todayIn()
  const { mark } = useImplantActions(patientId)
  const [on, setOn] = useState(today)
  const [crown, setCrown] = useState(implant.crown)
  const [reason, setReason] = useState<ImplantLoss | null>(null)
  const [checked, setChecked] = useState(false)
  const title = `${STAGE_DONE[stage]} · ${implant.tooth}`
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setChecked(true)
    if (stage === 'REMOVED' && !reason) return
    mark.mutate({ id: implant.id, stage, body: { on, crown: stage === 'CROWNED' ? crown.trim() : undefined, reason: reason ?? undefined } },
      { onSuccess: () => { haptic('success'); onClose() } })
  }
  return (
    <Sheet label={title} title={title} onClose={onClose}>
      <form className="implant-form" onSubmit={submit}>
        <label className="field"><span>Когда</span>
          <DateInput aria-label="Когда" value={on} min={implant.placedOn} max={today} onChange={(e) => e.target.value && setOn(e.target.value)} /></label>
        {stage === 'CROWNED' && (
          <div className="implant-field">
            <label className="field"><span>Какая коронка</span>
              <input value={crown} maxLength={100} placeholder="Попадёт в паспорт импланта" onChange={(e) => setCrown(e.target.value)} /></label>
            <div className="chips-pick" role="group" aria-label="Частые варианты">
              {CROWNS.map((c) => <button key={c} type="button" className="chip" aria-pressed={crown === c} onClick={() => setCrown(crown === c ? '' : c)}>{c}</button>)}
            </div>
          </div>
        )}
        {stage === 'REMOVED' && (
          <div className="implant-field">
            <p className="implant-label">Почему</p>
            <div className="chips-pick" role="group" aria-label="Почему сняли">
              {(Object.keys(LOSS) as ImplantLoss[]).map((k) => <button key={k} type="button" className="chip" aria-pressed={reason === k} onClick={() => setReason(k)}>{LOSS[k]}</button>)}
            </div>
            {checked && !reason && <p className="error">Выберите, почему сняли</p>}
            <p className="hint small">На карте зубов {implant.tooth} станет «Удалён». Запись останется: по таким записям видно, что было с каждой системой.</p>
          </div>
        )}
        {mark.error && <p className="error" role="alert">{Object.values(mark.error.fieldErrors)[0] ?? mark.error.message}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onClose}>Отмена</button>
          <button type="submit" className={stage === 'REMOVED' ? 'btn danger-fill' : 'btn primary'} disabled={mark.isPending}>{stage === 'REMOVED' ? 'Отметить снятым' : 'Отметить'}</button>
        </div>
      </form>
    </Sheet>
  )
}

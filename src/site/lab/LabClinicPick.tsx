import { Select } from '../../layout/Select'
import type { LinkLang } from '../linkPage'
import { shortName } from '../web'
import { LabIcon } from './LabIcon'
import { found, useTishClinics, type Picked } from './labClinicPick'
import { ownText } from './labOwnTexts'

/**
 * «Клиника или врач» с подсказкой клиник из Tish (V573, владелец 2026-12-28: «сразу предлагать клиники, которые есть в Tish, или
 * врачей»): пишут название или фамилию — под полем подходящие. Выбрали — номер не нужен, клиника увидит заказ у себя и ответит, её ли
 * он. Нет в Tish — вписывают как раньше.
 */
export function LabClinicPick({ lang, name, picked, error, onName, onPick }: {
  lang: LinkLang; name: string; picked: Picked | null; error?: string; onName: (name: string) => void; onPick: (p: Picked | null) => void
}) {
  const tr = ownText(lang)
  const clinics = useTishClinics()
  if (picked) {
    const { clinic, doctor } = picked
    return (
      <div className="lab-picked">
        <div className="lab-picked-row">
          <span><strong>{clinic.name}</strong> <span className="lab-tish">Tish</span><small>{[clinic.city, clinic.address].filter(Boolean).join(', ')}</small></span>
          <button type="button" className="btn" onClick={() => onPick(null)}>{tr('otherClinic')}</button>
        </div>
        {clinic.doctors.length > 1 && (
          <div className="field"><span>{tr('doctor')}</span>
            <Select aria-label={tr('doctor')} locale={lang} value={doctor ?? ''} onChange={(e) => onPick({ clinic, doctor: e.target.value || undefined })}>
              <option value="">{tr('anyDoctor')}</option>
              {clinic.doctors.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </div>
        )}
        <p className="hint small">{tr('pickedHint')}</p>
      </div>
    )
  }
  const list = found(clinics, name)
  return (
    <div className="lab-pick">
      <label className="field"><span>{tr('name')}</span>
        <input value={name} maxLength={80} autoComplete="off" placeholder={clinics.length > 0 ? tr('pickPlace') : undefined} aria-invalid={error ? true : undefined} onChange={(e) => onName(e.target.value)} />
        {error && <span className="error" role="alert">{error}</span>}
      </label>
      {list.length > 0 && (
        <div className="lab-pick-list" role="group" aria-label={tr('inTishList')}>
          <p className="hint small">{tr('inTishList')}</p>
          {list.map((p) => (
            <button key={`${p.clinic.code}-${p.doctor ?? ''}`} type="button" className="lab-pick-row" onClick={() => onPick(p)}>
              <span><strong>{p.doctor ? shortName(p.doctor) : p.clinic.name}</strong><small>{[p.doctor && p.clinic.name, p.clinic.city, !p.doctor && p.clinic.address].filter(Boolean).join(' · ')}</small></span>
              <LabIcon name="plus" size={18} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

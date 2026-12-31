import { useState } from 'react'

import { Select } from '../../layout/Select'
import type { LinkLang } from '../linkPage'
import { ownText } from './labOwnTexts'

/** Пункт «Вписать другого»: настоящее имя таким не бывает. */
const OTHER = '*'

/** Врач заказа — отдельно от клиники: известных выбирают из списка, другого вписывают. Не назвали — не страшно. */
export function LabDoctorField({ lang, names, value, error, onChange }: { lang: LinkLang; names: string[]; value: string; error?: string; onChange: (doctor: string) => void }) {
  const tr = ownText(lang)
  const [typing, setTyping] = useState(value !== '' && !names.includes(value))
  const pick = (picked: string) => {
    setTyping(picked === OTHER)
    onChange(picked === OTHER ? '' : picked)
  }
  return (
    <div className="field"><span>{tr('doctor')}</span>
      {names.length > 0 && (
        <Select aria-label={tr('doctor')} locale={lang} value={typing ? OTHER : value} onChange={(e) => pick(e.target.value)}>
          <option value="">{tr('noDoctor')}</option>
          {names.map((d) => <option key={d} value={d}>{d}</option>)}
          <option value={OTHER}>{tr('otherDoctor')}</option>
        </Select>
      )}
      {(names.length === 0 || typing) && (
        <input value={value} maxLength={80} autoComplete="off" autoFocus={names.length > 0} aria-label={tr(names.length > 0 ? 'doctorName' : 'doctor')} placeholder={tr('doctorPlace')} aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)} />
      )}
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  )
}

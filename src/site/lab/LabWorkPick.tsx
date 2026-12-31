import { useState } from 'react'

import { Select } from '../../layout/Select'
import { somText } from '../../lib/time'
import type { LinkLang } from '../linkPage'
import type { Own } from './labData'
import { ownText } from './labOwnTexts'
import { same } from './labPrice'
import { workGroups, type WorkItem } from './labWorkGroups'

/** Пункт «Вписать другую работу»: работы с таким названием не бывает. */
const OTHER = '*'

/** «Что сделать» — выпадающим списком по разделам прайса, цена рядом (владелец, 31.12.2026: «непонятно, может дропдауны»). Нет в прайсе — вписать. */
export function LabWorkPick({ lang, own, value, error, onPick }: { lang: LinkLang; own: Own; value: string; error?: string; onPick: (work: string) => void }) {
  const tr = ownText(lang)
  const groups = workGroups(own, lang)
  const known = groups.flatMap((g) => g.works).find((w) => same(w.name, value))
  const [typing, setTyping] = useState(value !== '' && !known)
  const pick = (picked: string) => {
    setTyping(picked === OTHER)
    onPick(picked === OTHER ? '' : picked)
  }
  const option = (w: WorkItem, key: string) => <option key={key} value={w.name}>{w.som == null ? w.name : `${w.name} · ${somText(w.som)}`}</option>
  return (
    <div className="field"><span>{tr('work')}</span>
      <Select aria-label={tr('work')} locale={lang} value={typing ? OTHER : known?.name ?? ''} valueLabel={typing ? tr('otherWork') : known?.name} aria-invalid={error && !typing ? true : undefined} onChange={(e) => pick(e.target.value)}>
        <option value="">{tr('pickWork')}</option>
        {groups.map((g, i) => g.title ? <optgroup key={g.title} label={g.title}>{g.works.map((w) => option(w, `${i}-${w.name}`))}</optgroup> : g.works.map((w) => option(w, w.name)))}
        <option value={OTHER}>{tr('otherWork')}</option>
      </Select>
      {typing && <input value={value} maxLength={80} autoComplete="off" autoFocus={value === ''} aria-label={tr('workName')} placeholder={tr('workPlace')} aria-invalid={error ? true : undefined} onChange={(e) => onPick(e.target.value)} />}
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  )
}

import type { Schemas } from '../api/client'
import { somText } from '../lib/time'
import { SERVICE_GROUPS, type ServiceGroup } from '../clinic/services'
import { Select } from '../layout/Select'
import './salarySections.css'
import type { SectionDraft } from './sectionPercents'

type Row = Schemas['SalaryControllerSalaryRow']

const pct = (v: number | string | undefined | null) => `${String(Number(v ?? 0)).replace('.', ',')}%`

/** Разбивка в карточке: выручка по разделу × процент = сом. Сервер присылает её, только если свой процент где-то задан. */
export function SectionBreakdown({ row: r }: { row: Row }) {
  const list = r.sections ?? []
  if (!list.length) return null
  return (
    <div className="salary-sections" aria-label="Процент по разделам прайса">
      <h3>Процент по разделам прайса</h3>
      <ul>
        {list.map((s) => (
          <li key={s.group ?? s.label}>
            <span>{s.label}{s.own ? '' : <span className="hint"> · общий</span>}</span>
            <span className="num">{somText(s.revenueSom)} × {pct(s.percent)} = <b>{somText(s.earnedSom)}</b></span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Поля «Свой процент по разделам»: раздел со своим процентом, остальные — общий. */
export function SectionPercentsField({ value, onChange, basePercent }: {
  value: SectionDraft[]; onChange: (v: SectionDraft[]) => void; basePercent: string
}) {
  const free = SERVICE_GROUPS.filter(([code]) => !value.some((s) => s.group === code))
  const set = (i: number, patch: Partial<SectionDraft>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  return (
    <div className="field section-percents" role="group" aria-label="Свой процент по разделам">
      <span>Свой процент по разделам прайса</span>
      {value.map((s, i) => (
        <div key={s.group} className="section-percents-row">
          <span>{SERVICE_GROUPS.find(([code]) => code === s.group)?.[1]}</span>
          <input inputMode="decimal" aria-label={`Процент: ${SERVICE_GROUPS.find(([code]) => code === s.group)?.[1]}`} value={s.percent}
            placeholder={basePercent || '0'} autoFocus={s.percent === ''} onChange={(e) => set(i, { percent: e.target.value.replace(/[^\d.,]/g, '') })} />
          <span>%</span>
          <button type="button" className="btn quiet" aria-label={`Убрать раздел: ${SERVICE_GROUPS.find(([code]) => code === s.group)?.[1]}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      {free.length > 0 && (
        <Select aria-label="Добавить раздел" value="" onChange={(e) => {
          if (e.target.value) onChange([...value, { group: e.target.value as ServiceGroup, percent: '' }])
        }}>
          <option value="">＋ Раздел прайса…</option>
          {free.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </Select>
      )}
      <span className="hint small">Раздел без своего процента — по общему {basePercent ? `(${pct(basePercent.replace(',', '.'))})` : ''}. Выручка приёма делится между его услугами по их цене.</span>
    </div>
  )
}

import { useId } from 'react'

import { Fold } from '../layout/Fold'
import { dayText } from '../warranty/text'
import type { KnownSystem } from './api'
import { knownOf, pickSize, sizeOf, withSize, type Draft, type DraftProblems } from './implantDraft'
import { inputNumber, MAKERS, sizeText } from './text'

/** Систем-подсказок над полем: больше — уже список, а не подсказка. */
const SHOWN_SYSTEMS = 4

/**
 * Поля одного импланта. Система и размер — кнопками из прежних записей клиники, партия — руками или с наклейки; номер по
 * каталогу, платформа и измерения — под «Ещё»: нужны не каждому.
 *
 * @param onSystem систему меняют отдельно: форма повторяет её у остальных имплантов, пока их не поправили сами
 */
export function ImplantFields({ draft: d, problems, systems, placedOn, onChange, onSystem }: {
  draft: Draft
  problems: DraftProblems
  systems: KnownSystem[]
  placedOn: string
  onChange: (patch: Partial<Draft>) => void
  onSystem: (system: string) => void
}) {
  const makers = useId()
  const known = knownOf(systems, d.system)
  const size = sizeOf(systems, d)
  const text = (key: 'article' | 'platform' | 'torque' | 'isq', label: string, max: number, hint?: string) => (
    <label className="field"><span>{label}</span>
      <input value={d[key]} maxLength={max} placeholder={hint} inputMode={key === 'torque' || key === 'isq' ? 'numeric' : undefined} autoCapitalize="characters"
        onChange={(e) => onChange({ [key]: e.target.value })} /></label>
  )
  const more = [d.article, d.platform, d.torque, d.isq, d.note].filter(Boolean).length
  return (
    <>
      <div className="implant-field">
        <label className="field"><span>Система</span>
          <input value={d.system} maxLength={60} list={makers} placeholder="Как на наклейке: Osstem TSIII SA" onChange={(e) => onSystem(e.target.value)} /></label>
        <datalist id={makers}>{MAKERS.map((m) => <option key={m} value={m} />)}</datalist>
        {systems.length > 0 && (
          <div className="chips-pick" role="group" aria-label="Что ставили раньше">
            {systems.slice(0, SHOWN_SYSTEMS).map((s) => (
              <button key={s.system} type="button" className="chip" aria-pressed={known === s} onClick={() => onSystem(s.system)}>{s.system}</button>
            ))}
          </div>
        )}
        {problems.system && <p className="error">{problems.system}</p>}
      </div>
      <div className="implant-field">
        <div className="implant-size">
          <label className="field"><span>Диаметр, мм</span>
            <input inputMode="decimal" value={d.diameter} placeholder="4,5" onChange={(e) => onChange(withSize(d, { diameter: e.target.value.slice(0, 5) }, systems))} /></label>
          <span aria-hidden="true">×</span>
          <label className="field"><span>Длина, мм</span>
            <input inputMode="decimal" value={d.length} placeholder="10" onChange={(e) => onChange(withSize(d, { length: e.target.value.slice(0, 5) }, systems))} /></label>
        </div>
        {known && known.sizes.length > 0 && (
          <div className="chips-pick" role="group" aria-label="Размеры, которые ставили раньше">
            {known.sizes.map((s) => (
              <button key={sizeText(s.diameterMm, s.lengthMm)} type="button" className="chip num" aria-pressed={size === s} aria-label={sizeText(s.diameterMm, s.lengthMm)}
                onClick={() => onChange(pickSize(d, s, systems))}>{inputNumber(s.diameterMm)} × {inputNumber(s.lengthMm)}</button>
            ))}
          </div>
        )}
        {(problems.diameter ?? problems.length) && <p className="error">{problems.diameter ?? problems.length}</p>}
      </div>
      <label className="field"><span>Партия (LOT)</span>
        <input value={d.lot} maxLength={40} autoCapitalize="characters" autoComplete="off" placeholder="Номер после «LOT» на наклейке" onChange={(e) => onChange({ lot: e.target.value })} /></label>
      {d.expiresOn && d.expiresOn < placedOn && (
        <p className="implant-warn" role="alert">На наклейке срок годности до {dayText(d.expiresOn)} — раньше дня установки. Проверьте упаковку.</p>
      )}
      <Fold title="Ещё: каталожный номер, платформа, усилие" meta={more || undefined}>
        <div className="implant-more">
          {text('article', 'Номер в каталоге (REF)', 40)}
          {text('platform', 'Платформа', 40, 'Regular, NP…')}
          {text('torque', 'Усилие, Н·см', 3)}
          {text('isq', 'Стабильность, ISQ', 3)}
          <label className="field wide"><span>Заметка</span>
            <input value={d.note} maxLength={300} placeholder="Например: с костным материалом" onChange={(e) => onChange({ note: e.target.value })} /></label>
        </div>
      </Fold>
      {(problems.torque ?? problems.isq) && <p className="error">{problems.torque ?? problems.isq}</p>}
    </>
  )
}

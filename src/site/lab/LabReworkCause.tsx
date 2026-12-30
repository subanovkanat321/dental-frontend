import { SomInput } from '../../layout/SomInput'
import type { LinkLang } from '../linkPage'
import { FAULTS, REASONS, reworkText, type ReworkFault, type ReworkReason } from './labReworkTexts'

export type Cause = { reason?: ReworkReason; fault?: ReworkFault; material: string }

/** Почему вернули и чья ошибка — кнопками, второе нажатие снимает. Материалы — только тем, кто видит деньги, и когда уже что-то выбрали. */
export function LabReworkCause({ lang, value, money, onChange }: { lang: LinkLang; value: Cause; money: boolean; onChange: (c: Cause) => void }) {
  const t = reworkText(lang)
  return (
    <>
      <div className="field" role="group" aria-label={t('why')}><span>{t('why')}</span>
        <div className="lab-flags">
          {REASONS.map((r) => <button key={r} type="button" className="btn small lab-chip" aria-pressed={value.reason === r} onClick={() => onChange({ ...value, reason: value.reason === r ? undefined : r })}>{t(r)}</button>)}
        </div>
      </div>
      <div className="field" role="group" aria-label={t('fault')}><span>{t('fault')}</span>
        <div className="lab-days is-two">
          {FAULTS.map((f) => <button key={f} type="button" className="btn" aria-pressed={value.fault === f} onClick={() => onChange({ ...value, fault: value.fault === f ? undefined : f })}>{t(f)}</button>)}
        </div>
      </div>
      {money && (value.reason || value.fault || value.material) && (
        <label className="field"><span>{t('material')}</span><SomInput value={value.material} onChange={(material) => onChange({ ...value, material })} /></label>
      )}
    </>
  )
}

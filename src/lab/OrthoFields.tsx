import type { LabPrice } from '../lib/labSite'
import { perText } from '../lib/labSite'
import { somText } from '../lib/time'
import { APPLIANCES, applianceOf, JAWS, orthoDetails, orthoName, PLASTIC, toggleDetail, withAppliance } from './ortho'
import type { WorkDraft } from './workDraft'

/** Длиннее сервер не примет (LabOrders). */
const MAX_NOTE = 80

/**
 * Работа ортодонта: аппарат кнопкой (сначала из прайса лаборатории — с ценой), челюсть и с чем он, цвет пластмассы. Всё выбранное
 * складывается в одну строку «Что именно» — её можно дописать или написать целиком своими словами.
 */
export function OrthoFields({ work: w, prices, onChange }: { work: WorkDraft; prices: readonly LabPrice[]; onChange: (patch: Partial<WorkDraft>) => void }) {
  const name = orthoName(w.kindNote)
  const appliance = applianceOf(name)
  const details = orthoDetails(w.kindNote)
  const pick = (next: string, priced?: LabPrice) => onChange({ kindNote: withAppliance(w.kindNote, next), priced, shade: applianceOf(next)?.plastic ? w.shade : '' })
  // Аппарат, который у лаборатории уже есть с ценой, второй раз без цены не показываем
  const others = APPLIANCES.filter((a) => !prices.some((p) => applianceOf(p.name) === a))
  return (
    <>
      <div className="field lab-priced">
        <span>Аппарат</span>
        <div className="chips-pick" role="group" aria-label="Аппарат">
          {prices.map((p) => (
            <button key={p.name} type="button" className="chip" aria-pressed={w.priced?.name === p.name} onClick={() => pick(p.name.replace(/\s*,\s*/g, ' '), p)}>
              {p.name}{p.priceSom != null && <span className="num hint">{somText(p.priceSom)}{perText(p.per, 'ru') && ` ${perText(p.per, 'ru')}`}</span>}
            </button>
          ))}
          {others.map((a) => (
            <button key={a.name} type="button" className="chip" aria-pressed={!w.priced && name === a.name} onClick={() => pick(a.name)}>{a.name}</button>
          ))}
        </div>
      </div>
      {name && (
        <div className="field">
          <span>Челюсть и детали</span>
          <div className="chips-pick" role="group" aria-label="Челюсть и детали">
            {[...JAWS, ...appliance?.details ?? []].map((d) => {
              const on = details.includes(d)
              return <button key={d} type="button" className="chip" aria-pressed={on} disabled={!on && w.kindNote.length + d.length + 2 > MAX_NOTE} onClick={() => onChange({ kindNote: toggleDetail(w.kindNote, d) })}>{d}</button>
            })}
          </div>
        </div>
      )}
      <label className="field"><span>Что именно</span>
        <input aria-label="Что именно" placeholder="Пластинка съёмная, верх, винт" value={w.kindNote} maxLength={MAX_NOTE} required autoComplete="off"
          onChange={(e) => onChange({ kindNote: e.target.value, priced: orthoName(e.target.value) === name ? w.priced : undefined })} /></label>
      {(appliance?.plastic || w.shade) && (
        <div className="field lab-shade">
          <span id={`lab-plastic-${w.key}`}>Цвет пластмассы <span className="hint">— необязательно</span></span>
          <div className="chips-pick" role="group" aria-labelledby={`lab-plastic-${w.key}`}>
            {PLASTIC.map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={w.shade === s} onClick={() => onChange({ shade: w.shade === s ? '' : s })}>{s}</button>
            ))}
          </div>
          <input aria-label="Цвет пластмассы" placeholder="Или своё: синий с красным" value={w.shade} maxLength={20} autoComplete="off" onChange={(e) => onChange({ shade: e.target.value })} />
        </div>
      )}
    </>
  )
}

import { Select } from '../layout/Select'
import { canalCount, PLAN_CANALS } from './canals'

/**
 * «Каналов» у лечения каналов в плане (V335 бэкенда, обращение врача): на каждый зуб — компактный выбор «17 · 3 канала ▾».
 * По умолчанию — по карте зуба или по типу зуба; врач меняет. Цена «за один канал» — подсказка × каналов, считает сервер.
 */
export function PlanCanalsPicker({ teeth, count, onChange, hint }: {
  teeth: number[]
  /** Сколько каналов у зуба сейчас (usePlanCanals) */
  count: (tooth: number) => number
  onChange: (tooth: number, canals: number) => void
  hint?: string
}) {
  if (teeth.length === 0) return null
  return (
    <div className="field plan-canals">
      <span>Каналов{teeth.length > 1 ? ' на зуб' : ''}</span>
      <div className="plan-canals-list" role="group" aria-label="Каналов на зуб">
        {teeth.map((t) => (
          <Select key={t} className="plan-canals-select" aria-label={`Каналов: зуб ${t}`} value={String(count(t))}
            onChange={(e) => onChange(t, Number(e.target.value))}>
            {PLAN_CANALS.map((n) => <option key={n} value={String(n)}>{`${t} · ${canalCount(n)}`}</option>)}
          </Select>
        ))}
      </div>
      <span className="hint small">{hint ?? 'По карте зуба или по типу зуба — поменяйте, если иначе'}</span>
    </div>
  )
}

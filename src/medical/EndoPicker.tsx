import { TOOTH_ENDO, type ToothEndo } from './toothStates'

/** Каналы (V296) — отдельно от состояния: «Пломба» и «Каналы запломбированы» ставятся вместе. */
export function EndoPicker({ value, onChange }: { value: ToothEndo; onChange: (e: ToothEndo) => void }) {
  const items: [ToothEndo, string][] = [['NONE', 'Нет'], ['PULP_REMOVED', TOOTH_ENDO.PULP_REMOVED], ['CANALS_FILLED', TOOTH_ENDO.CANALS_FILLED]]
  return (
    <div className="endo-picker">
      <span className="field-label">Каналы</span>
      <div className="segments wrap" role="group" aria-label="Каналы">
        {items.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{label}</button>
        ))}
      </div>
    </div>
  )
}

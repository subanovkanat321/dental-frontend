import { TOOTH_ENDO, type ToothEndo } from './toothStates'

/**
 * Каналы (V296) — отдельно от состояния: «Пломба» и «Каналы запломбированы» ставятся вместе.
 *
 * @param keep есть — первая кнопка «Не менять» (value null): «Несколько зубов» не трогает каналы, пока не выбрали
 */
export function EndoPicker({ value, onChange, keep }:
  | { keep?: false; value: ToothEndo; onChange: (e: ToothEndo) => void }
  | { keep: true; value: ToothEndo | null; onChange: (e: ToothEndo | null) => void }) {
  // null приходит только с keep — тогда onChange и принимает null
  const pick = onChange as (e: ToothEndo | null) => void
  const items: [ToothEndo | null, string][] = [
    ...(keep ? [[null, 'Не менять'] as [null, string]] : []),
    ['NONE', 'Нет'], ['PULP_REMOVED', TOOTH_ENDO.PULP_REMOVED], ['CANALS_FILLED', TOOTH_ENDO.CANALS_FILLED],
  ]
  return (
    <div className="endo-picker">
      <span className="field-label">Каналы</span>
      <div className="segments wrap" role="group" aria-label={keep ? 'Каналы для всех выбранных' : 'Каналы'}>
        {items.map(([k, label]) => (
          <button key={k ?? 'keep'} type="button" aria-pressed={value === k} onClick={() => pick(k)}>{label}</button>
        ))}
      </div>
    </div>
  )
}

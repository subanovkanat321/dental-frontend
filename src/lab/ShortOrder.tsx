import { somText } from '../lib/time'
import type { Expense, LabOrder, LabStatus } from './api'
import { dayText } from './text'

const PLACES: [LabStatus, string][] = [['SENT', 'У техника'], ['READY', 'Пришла'], ['FITTED', 'Стоит у пациента']]

/** Где работа сейчас: врач записывает и то, что уже пришло или стоит, — такой работе ни срок, ни письмо технику не нужны. */
export function WherePick({ value, onChange }: { value: LabStatus; onChange: (s: LabStatus) => void }) {
  return (
    <div className="field"><span>Где работа сейчас</span>
      <div className="chips-pick" role="group" aria-label="Где работа сейчас">
        {PLACES.map(([s, label]) => (
          <button key={s} type="button" className="chip" aria-pressed={value === s} onClick={() => onChange(s)}>{label}</button>
        ))}
      </div>
    </div>
  )
}

/** Расход, из которого делают заказ: второго не будет. Похожий заказ у пациента уже есть — предложить связать с ним. */
export function FromExpense({ expense: x, match, busy, onLink }: { expense: Expense; match?: LabOrder; busy: boolean; onLink: () => void }) {
  return (
    <section className="lab-from" aria-label="Расход на техника">
      <p><strong className="num">{somText(x.amountSom)}</strong> — расход{x.spentOn ? ` ${dayText(x.spentOn)}` : ''}{x.comment ? `, «${x.comment}»` : ''}</p>
      <p className="hint small">Он уже записан: второго расхода не будет, сумма станет ценой заказа.</p>
      {match && (
        <div className="lab-from-match" role="status">
          <p>Похоже, этот заказ уже есть в «Лаборатории»: <strong>{match.work}</strong>.</p>
          <button type="button" className="btn small" disabled={busy} onClick={onLink}>Связать расход с ним</button>
        </div>
      )}
    </section>
  )
}

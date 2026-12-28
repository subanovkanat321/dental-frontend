import { somText } from '../lib/time'
import type { Expense, Lab, LabOrder, LabStatus } from './api'
import { dayText } from './text'

/** Лабораторий кнопками — столько, чтобы на телефоне они встали в две строки. */
const SHOWN = 4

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

/** Лаборатория кнопками: сначала последние этого врача; «Не указывать» — выбрать её можно и потом (0); «Другая…» — весь список и новая. */
export function LabChips({ labs, recent, value, onChange, onOther }: {
  labs: readonly Lab[]
  recent: readonly number[]
  value: number
  onChange: (id: number) => void
  onOther: () => void
}) {
  const place = (l: Lab) => recent.includes(l.id) ? recent.indexOf(l.id) : recent.length
  const known = [...labs].sort((a, b) => place(a) - place(b))
  // Выбранная через «Другая…» — тоже кнопкой, даже если она дальше четвёртой
  const shown = known.filter((l, i) => i < SHOWN || l.id === value)
  return (
    <div className="field"><span>Лаборатория</span>
      <div className="chips-pick" role="group" aria-label="Лаборатория">
        <button type="button" className="chip" aria-pressed={value === 0} onClick={() => onChange(0)}>Не указывать</button>
        {shown.map((l) => (
          <button key={l.id} type="button" className="chip" aria-pressed={value === l.id} onClick={() => onChange(l.id)}>{l.name}</button>
        ))}
        <button type="button" className="chip" onClick={onOther}>{labs.length > shown.length ? 'Другая…' : '＋ Новая'}</button>
      </div>
    </div>
  )
}

/** Расход, из которого заводят работу: второго не будет. Похожая работа у пациента уже записана — предложить связать с ней. */
export function FromExpense({ expense: x, match, busy, onLink }: { expense: Expense; match?: LabOrder; busy: boolean; onLink: () => void }) {
  return (
    <section className="lab-from" aria-label="Расход на техника">
      <p><strong className="num">{somText(x.amountSom)}</strong> — расход{x.spentOn ? ` ${dayText(x.spentOn)}` : ''}{x.comment ? `, «${x.comment}»` : ''}</p>
      <p className="hint small">Он уже записан: второго расхода не будет, сумма станет ценой работы.</p>
      {match && (
        <div className="lab-from-match" role="status">
          <p>Похоже, эта работа уже есть в «Лаборатории»: <strong>{match.work}</strong>.</p>
          <button type="button" className="btn small" disabled={busy} onClick={onLink}>Связать расход с ней</button>
        </div>
      )}
    </section>
  )
}

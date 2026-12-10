import { somText } from './time'

/**
 * Кнопки суммы под полем оплаты долга (2026-12-08, «как у DentApp»): «Весь долг» и «Половина» — нажали, сумма в поле.
 * Половина — вверх до целого сома (долг 1 501 → 751). Долга нет — кнопок нет; «Весь долг» есть, даже если в поле он
 * и стоит: поправили сумму — вернуть одним нажатием. Сумму всё равно проверяет сервер.
 */
export function DebtSumChips({ debt, total, value, onPick }: {
  debt: number
  /** Долг пациента за все визиты (2026-12-10): больше долга приёма — «Весь долг» за все, «Этот приём» — только его */
  total?: number
  /** Что сейчас в поле суммы — нажатая кнопка подсвечена */
  value: string
  onPick: (amount: string) => void
}) {
  if (!Number.isFinite(debt) || debt <= 0) return null
  const half = Math.ceil(debt / 2)
  // Долг в 1 сом: половина — тот же весь долг, вторая кнопка лишняя
  const options: [string, number][] = total != null && total > debt ? [['Весь долг', total], ['Этот приём', debt]]
    : half < debt ? [['Весь долг', debt], ['Половина', half]] : [['Весь долг', debt]]
  return (
    <div className="chips-pick debt-chips" role="group" aria-label="Сколько платит">
      {options.map(([text, sum]) => (
        <button key={text} type="button" className="chip" aria-pressed={value === String(sum)} onClick={() => onPick(String(sum))}>
          {text} · <span className="num">{somText(sum)}</span>
        </button>
      ))}
    </div>
  )
}

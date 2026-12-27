import { Capsule } from '../../layout/Capsule'
import { somText } from '../../lib/time'
import type { Totals } from './api'
import { positions } from './text'

/** Тонкая капсула «посчитано N из M» (число — плиткой рядом). */
export function CountBar({ counted, total }: { counted: number; total: number }) {
  const percent = total > 0 ? (counted / total) * 100 : 0
  return <Capsule size="sm" percent={percent} now={counted} max={total} tone={percent >= 100 ? 'done' : 'accent'} label={`Посчитано ${counted} из ${total}`} />
}

/**
 * Итоги: «Посчитано», «Недостача», «Излишек» (суммы — по средней цене покупки, считает сервер). Ассистент денег склада не
 * видит (сервер сумм не присылает) — ему вместо сумм число расхождений.
 *
 * @param counted посчитано на экране сейчас (черновик считает сам — число растёт сразу, не дожидаясь сохранения)
 * @param diffs расхождений на экране сейчас
 * @param total сколько строк в листе (черновик показывает столько же, сколько строк на экране)
 */
export function TotalTiles({ totals, counted, diffs, total = totals.total, money }: {
  totals: Totals
  counted: number
  diffs: number
  total?: number
  money: boolean
}) {
  const sums = money && totals.shortageSom != null && totals.surplusSom != null
  return (
    <>
      <ul className={`survey-tiles tile-grid stocktake-tiles ${sums ? 'three' : ''}`} aria-label="Итоги инвентаризации">
        <li className="survey-tile"><span className="hint">Посчитано</span><b className="num">{counted} из {total}</b></li>
        {sums ? (
          <>
            <li className="survey-tile"><span className="hint">Недостача</span>
              <b className={totals.shortageSom ? 'num tone-bad' : 'num'}>{totals.shortageSom ? `≈ ${somText(totals.shortageSom!)}` : 'нет'}</b></li>
            <li className="survey-tile"><span className="hint">Излишек</span>
              <b className={totals.surplusSom ? 'num tone-ok' : 'num'}>{totals.surplusSom ? `≈ ${somText(totals.surplusSom!)}` : 'нет'}</b></li>
          </>
        ) : (
          <li className="survey-tile"><span className="hint">Расхождений</span><b className="num">{diffs || 'нет'}</b></li>
        )}
      </ul>
      {sums && (
        <p className="hint small stocktake-sum-note">
          Расхождений: {diffs}. Суммы — по средней цене покупки, как «Потери и пересчёт» в «Расходах на склад».
          {totals.unpriced > 0 && ` Без суммы: ${totals.unpriced} ${positions(totals.unpriced)} — у них не было поставок с ценой.`}
        </p>
      )}
    </>
  )
}

import { Capsule } from '../layout/Capsule'
import { somText } from '../lib/time'
import { goalShare, monthName, todayOf, type Earnings } from './earnings'

/** Сегодня — заработок по проценту или (без процента) принятое от пациентов. */
function byPercent(e: Earnings): boolean {
  return Number(e.percent ?? 0) > 0
}

/** Путь к цели капсулой, внутри — сколько осталось. Без цвета «тревоги»: это ориентир, а не план продаж. */
export function GoalCapsule({ e, size = 'md' }: { e: Earnings; size?: 'lg' | 'md' }) {
  const share = goalShare(e)
  if (share == null) return null
  const left = e.goalLeftSom ?? 0
  return (
    <Capsule size={size} percent={share * 100} tone={left > 0 ? 'accent' : 'done'} label="Путь к цели на месяц">
      {left > 0 ? `До цели ${somText(left)}` : 'Цель месяца достигнута'}
    </Capsule>
  )
}

/**
 * Блок «Мой заработок» в «Сводке дня» (компьютер ≥1280px): сегодня, за месяц и путь к цели. Нажать —
 * «Касса → Мой заработок». Компактно: сетку врачей не теснит.
 */
export function EarningsSummary({ e, onOpen }: { e: Earnings; onOpen?: () => void }) {
  return (
    <button type="button" className="ds-block ds-money" onClick={onOpen} aria-label="Мой заработок">
      <span className="ds-title">Мой заработок</span>
      <span className="ds-money-sum">{somText(todayOf(e))}</span>
      <span className="hint small">{byPercent(e) ? 'сегодня' : 'сегодня принято от ваших пациентов'}</span>
      <span className="earn-month">За {monthName(e.month)}: <b className="num">{somText(e.monthSom)}</b></span>
      <GoalCapsule e={e} />
    </button>
  )
}

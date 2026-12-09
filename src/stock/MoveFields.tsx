import type { Schemas } from '../api/client'
import { todayIn } from '../lib/time'
import { DateInput } from '../layout/DateInput'
import { isAssistant } from '../lib/roles'
import type { SupplyMove } from './supplyMove'

type Me = Schemas['BookingViewsMe']

/**
 * Поля движения: сколько, сумма поставки (не ассистенту — он денег не видит), дата поставки, «годен до».
 * Списание — только «сколько»: сумма и дата поставки к нему не относятся.
 */
export function MoveFields({ m, me, unit, writeOff = false }: { m: SupplyMove; me: Me; unit?: string; writeOff?: boolean }) {
  return (
    <>
      <label className="field">
        <span>Сколько{unit ? `, ${unit}` : ''}</span>
        <input type="number" min={1} step={1} inputMode="numeric" value={m.amount} onChange={(e) => m.setAmount(e.target.value)} />
      </label>
      {!(m.n > 0) && m.amount !== '' && <p className="error">Целое число больше 0</p>}
      {/* Ассистенту деньги не показываем: цену поставки вносит врач или админ */}
      {!writeOff && !isAssistant(me) && (
        <label className="field">
          <span>Сколько заплатили за поставку, сом — необязательно</span>
          <input type="number" min={0} inputMode="numeric" value={m.cost} onChange={(e) => m.setCost(e.target.value)} />
        </label>
      )}
      {!writeOff && (
        <label className="field">
          <span>Дата поставки</span>
          <DateInput value={m.deliveredOn} max={todayIn()} onChange={(e) => e.target.value && m.setDeliveredOn(e.target.value)} />
        </label>
      )}
      {/* Срок годности партии (V367): у материала — ближайший срок того, что на полке */}
      {!writeOff && (
        <label className="field">
          <span>Годен до — необязательно</span>
          <DateInput value={m.expiresOn} min={todayIn()} onChange={(e) => m.setExpiresOn(e.target.value)} />
        </label>
      )}
    </>
  )
}

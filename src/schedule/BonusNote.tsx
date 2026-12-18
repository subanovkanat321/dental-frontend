import type { Schemas } from '../api/client'
import { shortDate, somText } from '../lib/time'
import { bonusMax } from './cashback'
import type { DiscountDraft } from './discountDraft'

type Account = Schemas['CashbackAccount']

const KIND: Record<string, string> = {
  EARN: 'начислено', EARN_UNDO: 'начисление отменено', SPEND: 'списано', SPEND_UNDO: 'списание отменено', EXPIRE: 'сгорели',
  WELCOME: 'приветственные за подписку',
}

/**
 * «🎁 Бонусы: X · Списать N» в оплате (п. 11): ставит скидку «Бонусы» суммой — не больше остатка и предела клиники;
 * стоимость со скидкой считает и проверяет сервер. Списано — строка с суммой и «Не списывать»; ниже — журнал бонусов.
 * Есть скидка (любая, и бонусами) — строка «бонусы с этой оплаты не начисляются»: скидки и бонусы не суммируются.
 *
 * @param spentHere уже списано в этой оплате (при «Изменить» — доступно снова)
 */
export function BonusNote({ account, price, spentHere, discount, onChange }: {
  account: Account; price: number | null; spentHere: number; discount: DiscountDraft | null; onChange: (d: DiscountDraft | null) => void
}) {
  const available = account.balanceSom + spentHere
  if (!account.enabled) return null
  // Скидки и бонусы не суммируются (бэкенд, 2026-12-18): со скидкой — любой, и бонусами — с этой оплаты бонусы не начисляются
  const noEarn = discount != null && Number(discount.value) > 0
  if (available <= 0) {
    return noEarn ? <p className="pay-tag-note pay-bonus hint small" role="note">🎁 Со скидкой бонусы с этой оплаты не начисляются.</p> : null
  }
  const max = bonusMax(account, price, spentHere)
  const using = discount?.reason === 'BONUS'
  return (
    <div className="pay-tag-note pay-bonus" role="note" aria-label="Бонусы пациента">
      {using ? (
        <>
          <span>🎁 Списываем бонусами: <strong className="num">{somText(Number(discount!.value) || 0)}</strong> (доступно {somText(available)})</span>
          <button type="button" className="link" onClick={() => onChange(null)}>Не списывать</button>
        </>
      ) : (
        <>
          <span>🎁 Бонусы: <strong className="num">{somText(available)}</strong> · </span>
          <button type="button" className="btn small" disabled={max < 1 || (discount != null && discount.reason !== '')}
            title={discount ? 'Бонусы и другая скидка в одной оплате не складываются' : undefined}
            onClick={() => onChange({ kind: 'som', value: String(max), reason: 'BONUS', comment: '' })}>
            Списать{max > 0 ? ` ${somText(max)}` : ''}
          </button>
          {' '}<span className="hint small">до {account.spendPercent} % счёта{max < 1 && !price ? ' — укажите стоимость' : ''}</span>
        </>
      )}
      {noEarn && <span className="hint small">{using ? 'С оплаты бонусами новые бонусы не начисляются.' : 'Со скидкой бонусы с этой оплаты не начисляются.'}</span>}
      {(account.entries?.length ?? 0) > 0 && (
        <details>
          <summary>История бонусов</summary>
          <ul className="pay-bonus-log">
            {account.entries!.slice(0, 10).map((e) => (
              <li key={e.id}>
                <span className="num">{e.at ? shortDate(e.at) : ''}</span> {KIND[e.kind ?? ''] ?? e.kind}{' '}
                <strong className="num">{e.deltaSom > 0 ? '+' : '−'}{somText(Math.abs(e.deltaSom))}</strong>{e.by ? ` · ${e.by}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

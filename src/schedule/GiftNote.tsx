import type { Schemas } from '../api/client'
import { somText } from '../lib/time'
import { dateText } from '../print/gift'
import { giftDraft, type DiscountDraft } from './discountDraft'

type Gifts = Schemas['ClinicGiftsPatientGifts']

/**
 * «🎁 Сертификат клиники: 5 000 сом · Вычесть 3 000 сом» в оплате (V576): бесплатный сертификат вычитается скидкой — не
 * больше цены приёма и остатка; что не вошло, ждёт следующего приёма. Сумму считает форма (цену поправили — сама
 * пересчиталась), хватает ли — проверит сервер.
 *
 * @param max сколько выйдет вычесть сейчас
 * @param spentHere уже вычли в этой оплате (при «Изменить» — доступно снова)
 */
export function GiftNote({ gifts, spentHere, max, discount, onChange }: {
  gifts?: Gifts; spentHere: number; max: number; discount: DiscountDraft | null; onChange: (d: DiscountDraft | null) => void
}) {
  const available = (gifts?.leftSom ?? 0) + spentHere
  if (available <= 0) return null
  const until = gifts?.items?.[0]?.expiresOn
  return (
    <div className="pay-tag-note pay-bonus" role="note" aria-label="Сертификат клиники">
      {discount?.reason === 'GIFT' ? (
        <>
          <span>🎁 Вычитаем сертификат клиники: <strong className="num">{somText(max)}</strong>
            {available > max && <span className="hint small"> · останется {somText(available - max)}</span>}</span>
          <button type="button" className="link" onClick={() => onChange(null)}>Не вычитать</button>
        </>
      ) : (
        <>
          <span>🎁 Сертификат клиники: <strong className="num">{somText(available)}</strong>
            {until && <span className="hint small"> · до {dateText(until)}</span>}</span>
          <button type="button" className="btn small" disabled={max < 1} onClick={() => onChange(giftDraft())}>
            Вычесть{max > 0 ? ` ${somText(max)}` : ''}</button>
          {max < 1 ? <span className="hint small">сначала впишите стоимость</span>
            : discount && <span className="hint small">вместо другой скидки</span>}
        </>
      )}
    </div>
  )
}

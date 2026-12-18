import type { Schemas } from '../api/client'
import { biggerDraft, draftSomAt, fitsPolicy, sameDraft, type GiftOffer } from '../patients/birthdayGift'
import { somText } from '../lib/time'
import type { DiscountDraft } from './discountDraft'

type Policy = Schemas['DiscountPoliciesPolicy']

/**
 * Строка над скидкой: «🎂 Подарок на день рождения: скидка 10 % · Применить» (стоит в форме — «· Убрать»). Есть и скидка по
 * метке — пишем, что скидки не складываются и какая больше. Подставить нечего или нельзя — только подсказка.
 */
export function BirthdayGiftNote({ offers, ...rest }: {
  /** Один вариант или два «на выбор» */
  offers: GiftOffer[]
} & NoteProps) {
  return offers.length > 1 ? <GiftChoice offers={offers} {...rest} /> : offers[0] ? <OneGift offer={offers[0]} {...rest} /> : null
}

type NoteProps = {
  /** Скидка по метке (если есть) — для сравнения */
  tag: DiscountDraft | null
  tagName?: string
  price: number | null
  policy?: Policy
  discount: DiscountDraft | null
  onChange: (d: DiscountDraft | null) => void
}

function OneGift({ offer, tag, tagName, price, policy, discount, onChange }: { offer: GiftOffer } & NoteProps) {
  const som = offer.draft ? draftSomAt(price, offer.draft) : 0
  const what = `🎂 Подарок на день рождения: ${offer.what}${offer.draft?.kind === 'som' && som ? ` (${somText(som)})` : ''}`
  if (!offer.draft) return <p className="pay-tag-note muted" role="note">{what}{offer.code ? ` · код ${offer.code}` : ''}: {offer.why}</p>
  if (!fitsPolicy(offer.draft, price, policy)) {
    const why = !policy?.canGive ? 'скидку даёт руководитель' : `больше вашего предела (${policy.myMaxPercent} %) — решает руководитель`
    return <p className="pay-tag-note muted" role="note">{what}: {why}</p>
  }
  const on = sameDraft(discount, offer.draft)
  const tagFits = tag != null && fitsPolicy(tag, price, policy)
  const bigger = tagFits ? biggerDraft(offer.draft, tag, price) : null
  return (
    <>
      <p className={on ? 'pay-tag-note' : 'pay-tag-note muted'} role="note">
        {what} · {on
          ? <button type="button" className="link" onClick={() => onChange(null)}>Убрать</button>
          : <button type="button" className="link" onClick={() => onChange(offer.draft)}>Применить</button>}
      </p>
      {bigger && (
        <p className="hint small" role="note">
          Скидки не складываются: подарок — {somText(som)}, по метке{tagName ? ` «${tagName}»` : ''} — {somText(draftSomAt(price, tag))}.
          {bigger === 'gift' ? ' Подставляем бо́льшую — подарок.' : ' Подставляем бо́льшую — по метке.'}
        </p>
      )}
    </>
  )
}

/** «скидка 15 %» → «Скидка 15 %» — на кнопке. */
function upperFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * Подарок на выбор (2026-12-18): «🎂 Подарок на день рождения на выбор: [Скидка 15 % (900 сом)] или [Бесплатная профчистка
 * (2 500 сом)]». Сами не подставляем — выбирает пациент; выбрали один — он в скидке («✓ … · Убрать»), второй остаётся
 * кнопкой: передумали — нажать другой. Скидка в оплате одна: подарок заменяет скидку по метке, не складывается с ней.
 */
function GiftChoice({ offers, tag, tagName, price, policy, discount, onChange }: { offers: GiftOffer[] } & NoteProps) {
  const chosen = offers.find((o) => sameDraft(discount, o.draft))
  const tagFits = tag != null && fitsPolicy(tag, price, policy)
  return (
    <>
      <p className={chosen ? 'pay-tag-note' : 'pay-tag-note muted'} role="note" aria-label="Подарок на день рождения на выбор">
        🎂 Подарок на день рождения на выбор:{' '}
        {offers.map((o, i) => {
          const som = o.draft ? draftSomAt(price, o.draft) : 0
          const what = `${o.what}${o.draft?.kind === 'som' && som ? ` (${somText(som)})` : ''}`
          let item
          if (!o.draft) item = <span>{what}{o.code ? ` (код ${o.code})` : ''} — {o.why}</span>
          else if (!fitsPolicy(o.draft, price, policy)) {
            item = <span>{what} — {!policy?.canGive ? 'скидку даёт руководитель' : `больше вашего предела (${policy.myMaxPercent} %)`}</span>
          }
          else if (o === chosen) {
            item = <><b>✓ {what}</b> · <button type="button" className="link" onClick={() => onChange(null)}>Убрать</button></>
          }
          else item = <button type="button" className="link" onClick={() => onChange(o.draft)}>{upperFirst(what)}</button>
          return <span key={o.code ?? i}>{i > 0 && ' или '}{item}</span>
        })}
      </p>
      {tagFits && (
        <p className="hint small" role="note">
          Скидки не складываются: подарок заменит скидку по метке{tagName ? ` «${tagName}»` : ''} ({somText(draftSomAt(price, tag))}).
        </p>
      )}
    </>
  )
}

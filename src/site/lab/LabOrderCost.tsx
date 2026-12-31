import { dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { useLab } from './labContext'
import { moneyText } from './labMoneyTexts'
import type { OwnOrder } from './labOwnTexts'
import { LabFold } from './LabUi'

/** Сколько останется лаборатории с заказа: итог — в заголовке, расчёт раскрывают. Ни материалов, ни ставок ещё нет — считать нечего, карточки нет. */
export function LabOrderCost({ order: o }: { order: OwnOrder }) {
  const { lang } = useLab()
  const t = moneyText(lang)
  const c = o.cost
  if (!c || !o.priceSom || (c.materialSom == null && c.techsSom + c.reworkSom === 0)) return null
  const left = somText(o.priceSom - (c.materialSom ?? 0) - c.techsSom - c.reworkSom)
  return (
    <LabFold id="order-cost" title={t('costTitle')} brief={left}>
      <p className="hint small">{t('costHint')}</p>
      <dl className="lab-facts">
        <div>
          <dt>{t('materials')}{c.materialSom != null && !c.materialsFull && <small className="hint">{t('partly')}</small>}</dt>
          <dd className="num">{c.materialSom == null ? <a className="lab-textlink" href="#/prices">{t('enter')}</a> : somText(c.materialSom)}</dd>
        </div>
        <div><dt>{t('techs')}</dt><dd className="num">{somText(c.techsSom)}</dd></div>
        {c.reworkSom > 0 && <div><dt>{t('again')}</dt><dd className="num">{somText(c.reworkSom)}</dd></div>}
        <div><dt>{t(c.materialSom == null ? 'restBare' : 'rest')}</dt><dd className="num">{left}</dd></div>
      </dl>
    </LabFold>
  )
}

/** «Сумму меняли»: было → стало, когда и почему. */
export function LabPriceChanges({ order: o }: { order: OwnOrder }) {
  const { lang } = useLab()
  const t = moneyText(lang)
  if (!o.priceChanges?.length) return null
  return (
    <div className="lab-payments" role="group" aria-label={t('changes')}>
      <p className="hint small">{t('changes')}</p>
      {o.priceChanges.map((x) => (
        <p key={x.at} className="lab-change"><span className="num">{somText(x.wasSom)} → {x.som == null ? t('noSum') : somText(x.som)}</span> <span className="hint">{[linkDayText(lang, dateOf(x.at)), x.reason].filter(Boolean).join(' · ')}</span></p>
      ))}
    </div>
  )
}

import { somText } from '../../lib/time'
import type { AskWorld } from './labAsk'
import { askText } from './labAskTexts'
import { making } from './labData'
import { debtorsOf } from './labOwnTexts'

/**
 * Примеры в пустом окне — из этого же кабинета: настоящий номер заказа, техник и должник. По ним видно, что Альтрон не только отвечает,
 * но и делает: нажали — он уже спрашивает «Записать?».
 */
export function tips({ lang, works, own, techs, money, setup }: Pick<AskWorld, 'lang' | 'works' | 'own' | 'techs' | 'money' | 'setup'>, stock: boolean): { ask: string[]; make: string[] } {
  const t = askText(lang)
  const next = works.find(making)
  const maker = [...techs].filter((x) => x.role === 'TECHNICIAN').sort((a, b) => a.open - b.open)[0]
  const debtor = [...debtorsOf(own.clients)].sort((a, b) => b.dueSom - a.dueSom)[0]
  return {
    ask: [t('askAll'), t('askLate'), ...(money ? [t('askOwe')] : []), ...(techs.length ? [t('askFree')] : []), ...(stock ? [t('askStock')] : [])],
    make: [
      ...(next ? [t('doDue', { n: next.number })] : []), ...(next && maker ? [t('doGive', { n: next.number, who: maker.name })] : []),
      ...(money ? [t('doExpense', { som: somText(3000) })] : []), ...(money && debtor ? [t('doPay', { who: debtor.name, som: somText(debtor.dueSom) })] : []),
      ...(money && setup && maker && maker.dueSom > 0 ? [t('doPayout', { who: maker.name })] : []), t('askOrder'),
    ].slice(0, 5),
  }
}

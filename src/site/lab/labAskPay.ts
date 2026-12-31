import { dateOf, somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import type { AskAnswer, AskWorld } from './labAsk'
import { askText } from './labAskTexts'
import { debtorsOf, rest as unpaid, type OwnClient } from './labOwnTexts'
import { ownClinicHref } from './labRoute'

/** «Альтрон» лаборатории о деньгах клиник: какие заказы не оплачены, когда платили, кто должен и кому напомнить. */
const UNPAID = / (?:заказ|наряд|работ|эмне|кайсы|что)[а-яөүң]* .*(?:не (?:за|о)?плачен|не (?:за|о)платил|төлөнө элек|төлөнбөгөн)| (?:неоплаченн|төлөнбөгөн|төлөнө элек (?:заказ|наряд|жумуш))/
const LAST = / (?:когда|качан|последн[а-я]*|акыркы) /
const PAID = / (?:(?:за|о)?плат[а-я]*|рассчитал[а-я]*|төлө[а-яөүң]*|төлөм[а-яөүң]*) /
const DEBT = / долж[а-я]* | долг| задолж| карыз| не (за|о)?плат| напомн| напомин| эскерт| (?:выстав[а-я]*|отправ[а-я]*|скинь|пришли|сделай|жөнөт|жибер) (?:\S+ )?счет| счет[а-я]* (?:\S+ )?(?:жөнөт|жибер)/

export function payments(text: string, { client, about }: { client?: OwnClient; about?: { key: string; name: string } }, { lang, own, works, money }: AskWorld): AskAnswer | undefined {
  const t = askText(lang)
  const toMoney = { href: '#/money', label: t('toMoney') }
  // «Какие заказы не оплачены» — сами заказы; «кто не заплатил» — клиники, это ниже
  if (UNPAID.test(text)) {
    if (!money) return { say: t('noMoney') }
    const owed = works.filter((w) => w.own && unpaid(w.own) > 0 && (!about || w.clinicKey === about.key))
    return { say: (about ? t('of', { clinic: about.name }) : '') + (owed.length ? t('unpaid', { n: owed.length, som: somText(owed.reduce((n, w) => n + unpaid(w.own!), 0)) }) : t(about ? 'allPaid' : 'oweNone')), works: owed, link: toMoney }
  }
  if (LAST.test(text) && PAID.test(text) && (client || about)) {
    if (!money) return { say: t('noMoney') }
    // Клиника из Tish: её оплаты в кабинете не записывают
    if (!client) return { say: t('payTish', { who: about!.name }) }
    const paid = own.payments.filter((p) => p.clientId === client.id).sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0]
    return { say: paid ? t('lastPay', { who: client.name, day: linkDayText(lang, dateOf(paid.paidAt)), som: somText(paid.som) }) : t('lastPayNone', { who: client.name }), about: client.name, link: { href: ownClinicHref(client.id), label: client.name } }
  }
  if (!DEBT.test(text) && !(client && / (?:за|о)платил[аи]? | рассчитал[аи]?сь | төлөдүбү | төлөптүрбү /.test(text))) return undefined
  if (!money) return { say: t('noMoney') }
  if (client) return { about: client.name, topic: 'должен', say: client.dueSom > 0 ? t('owe1', { who: client.name, som: somText(client.dueSom) }) : t('owe1None', { who: client.name }), debtors: client.dueSom > 0 ? [client] : undefined, link: { href: ownClinicHref(client.id), label: client.name } }
  const all = [...debtorsOf(own.clients)].sort((a, b) => b.dueSom - a.dueSom)
  const top = all[0]
  return { topic: 'должен', debtors: all.slice(0, 5), say: top ? t('owe', { som: somText(own.money.dueSom), who: top.name, top: somText(top.dueSom) }) : t('oweNone'), link: toMoney }
}

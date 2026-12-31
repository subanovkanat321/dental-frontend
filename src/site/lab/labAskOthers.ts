import { somText } from '../../lib/time'
import { formatPhone } from '../../lib/phone'
import { phoneFromInput, phoneFromText } from '../../clinic/phone'
import { answerOf, asks, asWritten, capital, orders, type Doing, type Role } from './labAskDeal'
import { doText } from './labAskDoTexts'
import { closest, itemText, plain, stockIn, stockPick, sumIn, withoutSum, words } from './labAskWords'
import { bareNumber } from './labAskMoney'
import { ownClinicHref, techHref } from './labRoute'
import type { StockItem } from './labStockTexts'
import { teamText } from './labTeamTexts'

/** Дела Альтрона про склад, людей и поддержку Tish. */

const CAME = / (?:пришл[оаи]?|пришел|приш[её]л|привез[а-я]*|купил[аи]?|закупил[аи]?|приход[а-я]*|поступил[аои]?|получил[аи]?|добав[а-я]*|запиш[а-я]*|полож[а-я]*|келди|сатып алдык|кош|жаз) /
const TOOK = / (?:взял[аи]?|взято|потратил[аи]?|израсходова[а-я]*|списа[а-я]*|спиш[а-я]*|забрал[аи]?|использова[а-я]*|ушло|ушел|ушла|убер[а-я]*|жумшадык|алдык|алдым|кетти|чыгар) /
const LEFT = / (?:осталось|остался|осталась|остались|остаток|пересчитал[аи]?|пересчет|на складе сейчас|калды|калдык|кайра санадык) /
const STORE = / (?:склад[а-я]*|кампа[а-яөүң]*) /
/** Деньги у склада — только названные деньгами: «10 винтов за 3000», «на 3000 сом». Просто «100» — это штуки. */
const FOR = / (?:за|на|отдал[аи]?|заплатил[аи]?) (\d{1,3}(?:[ .]\d{3})+|\d{3,7})(?: сом[а-я]*)? /
const paidIn = (text: string) => {
  const m = FOR.exec(text)
  if (m) return Number(m[1]!.replace(/[ .]/g, ''))
  return / сом| тысяч| тыс | миң /.test(text) ? sumIn(text) : undefined
}
/** Количество: число, которого нет в названии позиции («M1.6», «A2»), — первое. */
function qtyIn(text: string, items: readonly StockItem[]): number | undefined {
  const own = items.flatMap((i) => words(i.name))
  const n = text.trim().split(' ').find((w) => /^\d{1,5}$/.test(w) && !own.includes(w))
  return n == null ? undefined : Number(n)
}

export const stock: Doing<'stock'> = {
  hear(said, world) {
    const { text } = said
    if (asks(said)) return undefined
    const items = stockIn(text, world.stock ?? [])
    if (!items.length) return undefined
    const move = LEFT.test(text) ? 'COUNT' : TOOK.test(text) ? 'OUT' : CAME.test(text) ? 'IN' : undefined
    if (!move) return undefined
    const som = move === 'IN' ? paidIn(text) : undefined
    const qty = qtyIn(som ? withoutSum(text) : text, items)
    // «Гипса осталось мало», «запиши коронку циркониевую»: без числа и без слова «склад» — не движение
    if (qty == null && (move === 'COUNT' || !STORE.test(text) && !/ (?:взял|спис|спиш|пришл|пришел|привез|купил|закупил|поступил|получил|израсход|келди|жумша)/.test(text))) return undefined
    if (move === 'IN' && / (?:добав|запиш|кош|жаз)/.test(text) && !STORE.test(text) && !/ (?:пришл|привез|купил|поступил|приход|келди)/.test(text)) return undefined
    const exact = stockPick(text, world.stock ?? [])
    return { kind: 'stock', itemId: exact.length === 1 ? exact[0]!.id : undefined, from: exact.length > 1 ? exact.map((i) => i.id) : undefined, move, qty, som }
  },
  more(deal, { text }, { stock: items = [] }) {
    const said = answerOf(text)
    const from = items.filter((i) => deal.from?.includes(i.id))
    const pick = deal.itemId == null ? closest(said, from, (i) => i.name) : stockPick(said, items)
    const index = deal.itemId == null && !pick.length ? from[Number(/^ (\d) $/.exec(said)?.[1] ?? 0) - 1] : undefined
    const item = pick.length === 1 ? pick[0] : index
    const som = deal.move === 'IN' ? paidIn(said) : undefined
    const qty = index ? undefined : bareNumber(said) ?? qtyIn(som ? withoutSum(said) : said, item ? [item] : items.filter((i) => i.id === deal.itemId))
    if (!item && qty == null && !som) return undefined
    return { ...deal, itemId: item?.id ?? deal.itemId, from: item ? undefined : deal.from, qty: qty ?? deal.qty, som: som ?? deal.som }
  },
  show(deal, { lang, stock: items = [], money }) {
    const t = doText(lang)
    const item = items.find((i) => i.id === deal.itemId)
    if (!item) return { deal, say: t('stItem'), choices: items.filter((i) => deal.from?.includes(i.id)).slice(0, 8).map((i) => ({ label: itemText(i), deal: { ...deal, itemId: i.id, from: undefined } })) }
    const amount = (n: number) => `${n} ${item.unit}`
    const name = item.name
    const form = `#/stock?item=${item.id}&kind=${deal.move}${deal.qty ? `&qty=${deal.qty}` : ''}`
    // «Купили гипс за 3000»: приход со склада пишет расход сам; а если склад не ведут — только расход
    const only = deal.som ? [{ label: t('stOnly'), deal: { kind: 'expense' as const, som: deal.som, category: 'MATERIALS' as const, note: name } }] : undefined
    if (deal.qty == null) return { deal, form, say: t(`st${deal.move}`, { name }), choices: only }
    if (deal.move === 'COUNT') return { deal, form, say: t('stCountOk', { name, was: amount(item.qty), qty: amount(deal.qty) }), ok: t('yesWrite') }
    if (deal.qty === 0) return { deal: { ...deal, qty: undefined }, form, say: t(`st${deal.move}`, { name }) }
    if (deal.move === 'IN') {
      const som = money ? deal.som : undefined
      return { deal: { ...deal, som }, form, say: t('stInOk', { name, qty: amount(deal.qty), left: amount(item.qty + deal.qty), som: som ? t('stSpent', { som: somText(som) }) : '' }), ok: t('yesWrite') }
    }
    if (item.qty <= 0) return { say: t('stEmpty', { name }), link: { href: `#/stock?item=${item.id}&kind=COUNT`, label: name } }
    if (deal.qty > item.qty) return { deal: { ...deal, qty: item.qty }, form, say: t('stShort', { name, left: amount(item.qty), qty: amount(item.qty) }), ok: t('yesWrite') }
    return { deal, form, say: t('stOutOk', { name, qty: amount(deal.qty), left: amount(item.qty - deal.qty) }), ok: t('yesWrite') }
  },
}

/** Слова просьбы — не имя: «добавь новую клинику Улыбка, 0555…» → «Улыбка». */
const NOT_NAME = /^(?:добав[а-я]*|запиш[а-я]*|созда[а-я]*|завед[а-я]*|внес[а-я]*|нов[а-я]{2,3}|клиник[а-яөү]*|техник[а-яөү]*|курьер[а-яөү]*|администратор[а-яөү]*|управляющ[а-я]*|башкаруучу[а-я]*|сотрудник[а-я]*|человек[а-я]*|в|с|и|его|ее|еще|дагы|номер[а-я]*|телефон[а-я]*|вотсап|ватсап|whatsapp|зовут|имя|аты|кош|кошуп|кой|жаз|жаңы|список|базу|команду|нам|мне|у|нас|появил[а-я]*|пришел|пришла|называ[а-я]*|пожалуйста|принял[аи]?|взял[аи]?|на|работу)$/
const withoutPhone = (raw: string) => raw.replace(/(?:\+|\b00)?[\d(][\d\s().-]{6,}\d/g, ' ')
function nameIn(raw: string): string | undefined {
  const quoted = /[«"“]([^»"”]{2,})[»"”]/.exec(raw)?.[1]
  if (quoted) return quoted.trim()
  const kept = words(withoutPhone(raw)).filter((w) => !NOT_NAME.test(w))
  const name = asWritten(withoutPhone(raw), kept.join(' '))
  return name && /\p{L}{2,}/u.test(name) ? name.split(' ').map(capital).join(' ').slice(0, 80) : undefined
}
const NEW = / (?:добав[а-я]*|запиш[а-я]*|созда[а-я]*|завед[а-я]*|внес[а-я]*|нов(?:ая|ый|ую|ого)|кош|кошуп|жаңы) /
const phoneIn = (raw: string) => { const p = phoneFromText(raw); return p == null ? undefined : phoneFromInput(p) }

export const client: Doing<'client'> = {
  hear(said, world) {
    const { text, raw } = said
    // «Новый заказ для клиники…», «расход», «цена для клиники» — о другом
    if (!NEW.test(text) || !/ (?:клиник[ауыи]?|клиниканы) /.test(text) || asks(said) || / (?:заказ|наряд|расход|цен|оплат|коронк|сообщ|чыгым|баа)/.test(text)) return undefined
    const name = nameIn(raw)
    if (!name && !orders(text) && !/^ (?:новая|жаңы) клиник[а-я]* $/.test(text)) return undefined
    const near = name ? world.own.clients.find((c) => plain(c.name) === plain(name)) : undefined
    if (near) return { say: doText(world.lang)('clHave', { name: near.name }), link: { href: ownClinicHref(near.id), label: near.name } }
    return { kind: 'client', name, phone: phoneIn(raw) }
  },
  more(deal, { raw }) {
    const phone = phoneIn(raw)
    const name = deal.name && !phone ? undefined : nameIn(raw)
    return phone || name ? { ...deal, name: deal.name ?? name, phone: phone ?? deal.phone } : undefined
  },
  show(deal, { lang }) {
    const t = doText(lang)
    if (!deal.name) return { deal, say: t('clName') }
    if (!deal.phone) return { deal, say: t('clPhone', { name: deal.name }) }
    return { deal, say: t('clOk', { name: deal.name, phone: formatPhone(deal.phone.replace(/\D/g, '')) }), ok: t('yesAdd') }
  },
}

const ROLE: readonly [RegExp, Role][] = [[/ курьер/, 'COURIER'], [/ администратор/, 'ADMIN'], [/ (?:управляющ|башкаруучу)/, 'MANAGER'], [/ (?:техник|сотрудник|кызматкер)/, 'TECHNICIAN']]

export const person: Doing<'person'> = {
  hear(said, world) {
    const { text, raw } = said
    const role = ROLE.find(([re]) => re.test(text))?.[1]
    if (!role || !NEW.test(text) || asks(said) || / (?:заказ|наряд|работу|задани|расход|аванс|преми|оклад|зарплат|сообщ|коронк|айлык)/.test(text)) return undefined
    const name = nameIn(raw)?.replace(/[\d]/g, '').trim() || undefined
    if (!name && !orders(text) && !/^ (?:новый|жаңы) [а-я]+ $/.test(text)) return undefined
    const have = name ? world.techs.find((x) => plain(x.name) === plain(name)) : undefined
    if (have) return { say: doText(world.lang)('peHave', { name: have.name }), link: { href: techHref(have.id), label: have.name } }
    return { kind: 'person', name, phone: phoneIn(raw), role }
  },
  more(deal, { text, raw }) {
    const phone = phoneIn(raw)
    const role = ROLE.find(([re]) => re.test(text))?.[1]
    const name = deal.name && !phone ? undefined : nameIn(raw)?.replace(/\d/g, '').trim() || undefined
    return phone || name || role ? { ...deal, name: deal.name ?? name, phone: phone ?? deal.phone, role: role ?? deal.role } : undefined
  },
  show(deal, { lang, setup, owner }) {
    const t = doText(lang)
    if (!setup) return { say: t('noSetup') }
    if (!owner && (deal.role === 'ADMIN' || deal.role === 'MANAGER')) return { say: t('peOwner') }
    if (!deal.name) return { deal, say: t('peName') }
    if (!deal.phone) return { deal, say: t('pePhone', { name: deal.name }) }
    return { deal, say: t('peOk', { role: teamText(lang)(deal.role), name: deal.name, phone: formatPhone(deal.phone.replace(/\D/g, '')) }), ok: t('yesAdd') }
  },
}

const TO_TISH = / (?:в поддержку|в тиш|в tish|команде tish|команде тиш|поддержке|разработчик[а-я]*|тишке|колдоого|tish ?командасына|тиш командасына) /

export const support: Doing<'support'> = {
  hear(said) {
    const { text, raw } = said
    if (!TO_TISH.test(text) || !/ (?:напиш|отправ|переда|скаж|сообщ|спрос|задай|жаз|айт|жөнөт)/.test(text) || / как /.test(text)) return undefined
    const m = /[:—]\s*(.{3,})$/.exec(raw) ?? /,?\s+что(?:бы)?\s+(.{3,})$/i.exec(raw)
    return { kind: 'support', text: m ? capital(m[1]!.trim()).slice(0, 1000) : undefined }
  },
  more: (deal, { raw }) => deal.text || raw.trim().length < 3 ? undefined : { ...deal, text: capital(raw.trim()).slice(0, 1000) },
  show(deal, { lang }) {
    const t = doText(lang)
    return deal.text ? { deal, say: t('suOk', { text: deal.text }), ok: t('yesSend') } : { deal, say: t('suText') }
  },
}

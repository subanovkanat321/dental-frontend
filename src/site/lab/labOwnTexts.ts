import type { Schemas } from '../../api/client'
import { somText } from '../../lib/time'
import { linkDayText, translator, type LinkLang } from '../linkPage'

export type OwnOrder = Schemas['LabClientViewsOrder']
export type OwnClient = Schemas['LabClientViewsClient']
export type OwnStatus = OwnOrder['status']

/** Порядок работы: по нему и подсказка «дальше», и кнопки состояния. */
export const STATUSES: OwnStatus[] = ['ACCEPTED', 'IN_WORK', 'FITTING_READY', 'DONE', 'SHIPPED']

/** Тексты «Своих клиник» кабинета лаборатории (V556 бэкенда), страницы клиники и сообщений в WhatsApp — ru/ky. */
const TEXTS = {
  ru: {
    tab: 'Мои клиники', add: 'Новый заказ', emptyTitle: 'Ведите здесь и клиники, которых нет в Tish',
    empty1: 'Запишите заказ: клиника, работа, срок и сумма.', empty2: 'Работа готова — одна кнопка, и в вашем WhatsApp уже набрано сообщение клинике.',
    empty3: 'По ссылке из сообщения клиника видит все свои работы у вас и сколько должна.',
    ACCEPTED: 'Принят', IN_WORK: 'В работе', FITTING_READY: 'Готово к примерке', DONE: 'Готово', SHIPPED: 'Отдано',
    working: 'В работе', ready: 'Готово, не отдано', closed: 'Отдано', due: 'срок {date}', late: 'просрочено', unpaid: 'не оплачено', paid: 'оплачено',
    writeACCEPTED: 'Написать: принято', writeIN_WORK: 'Написать: в работе', writeFITTING_READY: 'Готово к примерке — написать', writeDONE: 'Готово — написать', writeSHIPPED: 'Отдано — написать',
    told: 'Клинике написали: «{status}», {date}', notTold: 'Об этом клинике ещё не писали', message: 'Сообщение клинике',
    send: 'Написать в WhatsApp', again: 'Написать ещё раз', status: 'Состояние', back: 'Все заказы', edit: 'Изменить', remove: 'Удалить', removeAsk: 'Удалить заказ № {n}? Клиника перестанет видеть его по ссылке.',
    rework: 'Вернули на переделку', reworked: 'переделка', reworkHint: 'Когда отдадите снова? Сумма и оплата останутся прежними.', reworkSave: 'В переделку', repeat: 'Повторить заказ', unitPrice: '{n} × {som} — по прошлой цене', msgRework: 'Взяли на переделку.',
    unpay: 'Отменить оплату', order: 'Заказ № {n}', call: 'Позвонить',
    owedYou: 'Вам должны', gotMonth: 'получено в этом месяце: {som}', inWorkSom: 'в работе на {som}', whoOwes: 'Кто должен', takePay: 'Принять оплату', paySum: 'Сколько заплатили, сом',
    payHint: 'Сначала закроем готовые работы, старые — первыми. Остаток пойдёт в предоплату.', payDone: 'Записать оплату', paidPart: 'внесено {paid}, осталось {rest}', payments: 'Последние оплаты', paymentFor: 'заказы: {list}',
    undoPay: 'Отменить', undoPayAsk: 'Отменить оплату {som}? Работы снова станут неоплаченными.', unpayAsk: 'Отменить всё, что внесли за заказ № {n}?', msgRest: 'Осталось оплатить — {som}.', billRest: '{price}, осталось {rest}',
    client: 'Клиника', newClient: '+ Новая клиника', name: 'Клиника или врач', phone: 'WhatsApp клиники', phoneHint: 'Сюда вы сами отправите сообщение. Tish на этот номер ничего не шлёт.',
    labName: 'Название вашей лаборатории', labNameHint: 'Так вы подпишетесь в сообщениях. Спросим один раз.', work: 'Что сделать', teeth: 'Зубы', shade: 'Цвет', mark: 'Метка пациента',
    markHint: 'номер или инициалы — без полного имени', dueLabel: 'Срок', tomorrow: 'Завтра', in3: 'Через 3 дня', in7: 'Через неделю', price: 'Сумма, сом', optional: 'можно позже',
    save: 'Сохранить', cancel: 'Отмена', clients: 'Клиники', owes: 'должны {som}', openN: 'в работе: {n}', seen: 'открывали страницу {date}', notSeen: 'страницу ещё не открывали', inTish: 'Уже в Tish — наряды может присылать сама',
    bill: 'Напомнить об оплате', invite: 'Пригласить в Tish', newLink: 'Новая ссылка', newLinkAsk: 'Прежняя ссылка перестанет открываться. Сделать новую?',
    removeClient: 'Убрать клинику', removeClientAsk: 'Убрать {name} из списка?', rename: 'Подпись в сообщениях: {name}', failed: 'Не получилось — попробуйте ещё раз.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
    hello: 'Здравствуйте! Это {lab}.', orderLine: 'Заказ № {n}: {work}.', msgACCEPTED: 'Приняли в работу.', msgIN_WORK: 'Уже в работе.', msgFITTING_READY: 'Готово к примерке.', msgDONE: 'Работа готова, можно забирать.', msgSHIPPED: 'Работу отдали вам.',
    msgDue: 'Срок — {date}.', msgPrice: 'Сумма — {som}.', msgLink: 'Все ваши работы у нас: {url}', msgBill: 'Напоминаем об оплате:', msgTotal: 'Всего — {som}.',
    msgInvite: 'Мы ведём ваши заказы в Tish. Подключите клинику — и сможете отправлять наряды нам прямо из карточки пациента и видеть, что готово. Там же запись пациентов и касса, это бесплатно. Откройте страницу и нажмите «Подключить клинику»: {url}',
    pageTitle: 'Ваши работы', pageFrom: 'Лаборатория {lab} для {client}', pageCall: 'Позвонить', pageEmpty: 'Работ сейчас нет', pageDue: 'К оплате', pageReady: 'Готово — можно забрать', msgClient: 'Здравствуйте! Это {client}. ', pageGone: 'Попросите лабораторию прислать новую.',
    pageKeep: 'Сохраните ссылку: состояние работ здесь обновляется само.', promoTitle: 'Отправляйте наряды из карточки пациента', promo: 'В Tish врач выбирает зуб и цвет — наряд сразу у лаборатории {lab}, а вы видите, что готово к приёму. Там же запись пациентов, карта зубов и касса. Бесплатно.',
    promoJoin: 'Подключить клинику', promoHave: 'Уже в Tish — добавить лабораторию',
  },
  ky: {
    tab: 'Клиникаларым', add: 'Жаңы заказ', emptyTitle: 'Tishте жок клиникаларды да ушул жерде жүргүзүңүз',
    empty1: 'Заказды жазыңыз: клиника, жумуш, мөөнөт жана сумма.', empty2: 'Жумуш даяр болгондо бир баскыч басасыз — WhatsApp’ыңызда клиникага билдирүү даяр турат.',
    empty3: 'Билдирүүдөгү шилтемеден клиника сиздеги бардык жумуштарын жана карызын көрөт.',
    ACCEPTED: 'Кабыл алынды', IN_WORK: 'Иштелүүдө', FITTING_READY: 'Ченөөгө даяр', DONE: 'Даяр', SHIPPED: 'Берилди',
    working: 'Иштелүүдө', ready: 'Даяр, бериле элек', closed: 'Берилди', due: 'мөөнөтү {date}', late: 'мөөнөтү өттү', unpaid: 'төлөнө элек', paid: 'төлөндү',
    writeACCEPTED: 'Жазуу: кабыл алынды', writeIN_WORK: 'Жазуу: иштелүүдө', writeFITTING_READY: 'Ченөөгө даяр — жазуу', writeDONE: 'Даяр — жазуу', writeSHIPPED: 'Берилди — жазуу',
    told: 'Клиникага жазылды: «{status}», {date}', notTold: 'Бул тууралуу клиникага жазыла элек', message: 'Клиникага билдирүү',
    send: 'WhatsApp’ка жазуу', again: 'Дагы бир жолу жазуу', status: 'Абалы', back: 'Бардык заказдар', edit: 'Өзгөртүү', remove: 'Өчүрүү', removeAsk: '№ {n} заказды өчүрөсүзбү? Клиника аны шилтемеден көрбөй калат.',
    rework: 'Кайра жасоого кайтарышты', reworked: 'кайра жасоо', reworkHint: 'Кайра качан бересиз? Сумма жана төлөм мурункудай калат.', reworkSave: 'Кайра жасоого', repeat: 'Заказды кайталоо', unitPrice: '{n} × {som} — мурунку баа боюнча', msgRework: 'Кайра жасоого алдык.',
    unpay: 'Төлөмдү жокко чыгаруу', order: '№ {n} заказ', call: 'Чалуу',
    owedYou: 'Сизге карыз', gotMonth: 'бул айда алынды: {som}', inWorkSom: 'иштелүүдө: {som}', whoOwes: 'Ким карыз', takePay: 'Төлөм алуу', paySum: 'Канча төлөдү, сом',
    payHint: 'Адегенде даяр жумуштар жабылат, эскилери биринчи. Калганы алдын ала төлөм болот.', payDone: 'Төлөмдү жазуу', paidPart: 'төлөндү {paid}, калды {rest}', payments: 'Акыркы төлөмдөр', paymentFor: 'заказдар: {list}',
    undoPay: 'Жокко чыгаруу', undoPayAsk: '{som} төлөмү жокко чыгарылсынбы? Жумуштар кайра төлөнбөгөн болот.', unpayAsk: '№ {n} заказ үчүн төлөнгөндүн баары жокко чыгарылсынбы?', msgRest: 'Төлөнө турганы — {som}.', billRest: '{price}, калды {rest}',
    client: 'Клиника', newClient: '+ Жаңы клиника', name: 'Клиника же дарыгер', phone: 'Клиниканын WhatsApp’ы', phoneHint: 'Билдирүүнү бул номерге өзүңүз жөнөтөсүз. Tish бул номерге эч нерсе жөнөтпөйт.',
    labName: 'Лабораторияңыздын аталышы', labNameHint: 'Билдирүүлөрдө ушундай кол коёсуз. Бир гана жолу сурайбыз.', work: 'Эмне жасоо керек', teeth: 'Тиштер', shade: 'Түсү', mark: 'Бейтаптын белгиси',
    markHint: 'номер же инициалдар — толук аты жок', dueLabel: 'Мөөнөтү', tomorrow: 'Эртең', in3: '3 күндөн кийин', in7: 'Бир жумадан кийин', price: 'Суммасы, сом', optional: 'кийин жазса болот',
    save: 'Сактоо', cancel: 'Жокко чыгаруу', clients: 'Клиникалар', owes: 'карызы {som}', openN: 'иште: {n}', seen: 'баракчаны {date} ачкан', notSeen: 'баракчаны ача элек', inTish: 'Tishте бар — наряддарды өзү жөнөтө алат',
    bill: 'Төлөмдү эскертүү', invite: 'Tishке чакыруу', newLink: 'Жаңы шилтеме', newLinkAsk: 'Мурунку шилтеме ачылбай калат. Жаңысын жасайлыбы?',
    removeClient: 'Клиниканы алып салуу', removeClientAsk: '{name} тизмеден алынсынбы?', rename: 'Билдирүүдөгү кол тамга: {name}', failed: 'Болгон жок — кайра аракет кылыңыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
    hello: 'Саламатсызбы! Бул {lab}.', orderLine: '№ {n} заказ: {work}.', msgACCEPTED: 'Ишке кабыл алдык.', msgIN_WORK: 'Иштелүүдө.', msgFITTING_READY: 'Ченөөгө даяр.', msgDONE: 'Жумуш даяр, алып кетсеңиз болот.', msgSHIPPED: 'Жумушту сизге бердик.',
    msgDue: 'Мөөнөтү — {date}.', msgPrice: 'Суммасы — {som}.', msgLink: 'Биздеги бардык жумуштарыңыз: {url}', msgBill: 'Төлөм жөнүндө эскертебиз:', msgTotal: 'Баары — {som}.',
    msgInvite: 'Заказдарыңызды Tishте жүргүзөбүз. Клиниканы кошуңуз — наряддарды бейтаптын картасынан түз жөнөтүп, эмне даяр экенин көрүп турасыз. Бейтаптарды жазуу жана касса да ошол жерде, акысыз. Баракчаны ачып, «Клиниканы кошуу» басыңыз: {url}',
    pageTitle: 'Сиздин жумуштар', pageFrom: '{client} үчүн {lab} лабораториясы', pageCall: 'Чалуу', pageEmpty: 'Азыр жумуш жок', pageDue: 'Төлөнө турган', pageReady: 'Даяр — алып кетсе болот', msgClient: 'Саламатсызбы! Бул {client}. ', pageGone: 'Лабораториядан жаңысын сураныңыз.',
    pageKeep: 'Шилтемени сактап коюңуз: жумуштардын абалы өзү жаңырат.', promoTitle: 'Наряддарды бейтаптын картасынан жөнөтүңүз', promo: 'Tishте дарыгер тишти жана түсүн тандайт — наряд дароо {lab} лабораториясында болот, сиз эмне даяр экенин көрөсүз. Бейтаптарды жазуу, тиш картасы жана касса да ошол жерде. Акысыз.',
    promoJoin: 'Клиниканы кошуу', promoHave: 'Tishте бар — лабораторияны кошуу',
  },
} as const

export const ownText = (lang: LinkLang) => translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)

/** «Коронка, 36, A2 (К-12)» — чтобы врач понял, о какой работе речь. */
export const workLine = (o: Pick<OwnOrder, 'work' | 'teeth' | 'shade' | 'mark'>) =>
  [o.work, o.teeth, o.shade].filter(Boolean).join(', ') + (o.mark ? ` (${o.mark})` : '')

/** Сколько ещё должны за заказ. */
export const rest = (o: Pick<OwnOrder, 'priceSom' | 'paidSom' | 'paidAt'>) => o.paidAt ? 0 : (o.priceSom ?? 0) - o.paidSom

/** Готовое сообщение клинике о заказе. Срок — пока делаем, сумма — когда готово: раньше времени о деньгах не пишем. */
export function orderMessage(lang: LinkLang, lab: string, o: OwnOrder, status: OwnStatus, url?: string | null): string {
  const tr = ownText(lang)
  const done = status === 'DONE' || status === 'SHIPPED'
  return [
    tr('hello', { lab }),
    `${tr('orderLine', { n: o.number, work: workLine(o) })} ${tr(o.rework && status === 'IN_WORK' ? 'msgRework' : `msg${status}`)}`,
    !done && o.dueOn ? tr('msgDue', { date: linkDayText(lang, o.dueOn) }) : '',
    done && o.priceSom && !o.paidAt ? tr(o.paidSom ? 'msgRest' : 'msgPrice', { som: somText(rest(o)) }) : '',
    url ? tr('msgLink', { url }) : '',
  ].filter(Boolean).join('\n')
}

/** Готово или отдано, но не оплачено. */
export const owed = (o: OwnOrder) => (o.status === 'DONE' || o.status === 'SHIPPED') && !o.paidAt && Boolean(o.priceSom)

export function billMessage(lang: LinkLang, lab: string, orders: OwnOrder[], client: OwnClient): string {
  const tr = ownText(lang)
  const list = orders.filter((o) => o.clientId === client.id && owed(o))
  return [`${tr('hello', { lab })} ${tr('msgBill')}`, ...list.map((o) => `№ ${o.number} — ${workLine(o)}: ${o.paidSom ? tr('billRest', { price: somText(o.priceSom!), rest: somText(rest(o)) }) : somText(o.priceSom!)}`),
    tr('msgTotal', { som: somText(client.dueSom) }), client.url ? tr('msgLink', { url: client.url }) : ''].filter(Boolean).join('\n')
}

export const inviteMessage = (lang: LinkLang, lab: string, url: string) => {
  const tr = ownText(lang)
  return `${tr('hello', { lab })} ${tr('msgInvite', { url })}`
}

/** Следующий шаг для главной кнопки в списке; отдано — шага нет. */
export const nextStatus = (o: OwnOrder): OwnStatus | null => o.status === 'SHIPPED' ? null : o.status === 'DONE' ? 'SHIPPED' : 'DONE'

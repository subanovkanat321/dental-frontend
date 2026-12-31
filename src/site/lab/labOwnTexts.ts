import type { Schemas } from '../../api/client'
import { somNumber, somText } from '../../lib/time'
import { linkDayText, translator, type LinkLang } from '../linkPage'

export type OwnOrder = Schemas['LabClientViewsOrder']
export type OwnClient = Schemas['LabClientViewsClient']
export type OwnStatus = OwnOrder['status']
type Work = Schemas['LabClientViewsWork']

/** Порядок работы: по нему и подсказка «дальше», и кнопки состояния. */
export const STATUSES: OwnStatus[] = ['ACCEPTED', 'IN_WORK', 'FITTING_READY', 'DONE', 'SHIPPED']

/** Тексты «Своих клиник» кабинета лаборатории (V556 бэкенда), страницы клиники и сообщений в WhatsApp — ru/ky. */
const TEXTS = {
  ru: {
    ACCEPTED: 'Принят', IN_WORK: 'В работе', FITTING_READY: 'Готово к примерке', DONE: 'Готово', SHIPPED: 'Отдано',
    working: 'В работе', ready: 'Готово, не отдано', closed: 'Отдано', unpaid: 'не оплачено', paid: 'оплачено',
    writeACCEPTED: 'Написать: принято', writeIN_WORK: 'Написать: в работе', writeFITTING_READY: 'Готово к примерке — написать', writeDONE: 'Готово — написать', writeSHIPPED: 'Отдано — написать',
    told: 'Клинике написали: «{status}», {date}', notTold: 'Об этом клинике ещё не писали', message: 'Сообщение клинике',
    send: 'Написать в WhatsApp', again: 'Написать ещё раз', status: 'Состояние', edit: 'Изменить', remove: 'Удалить', removeAsk: 'Удалить заказ № {n}? Клиника перестанет видеть его по ссылке.',
    rework: 'Вернули на переделку', reworked: 'переделка', reworkSave: 'В переделку', unitPrice: '{n} × {som}', byPrice: 'По прайсу', byClient: 'Как этой клинике в прошлый раз', byOwn: 'Цена этой клиники', useOwn: 'Цена этой клиники — {som}', usePrice: 'По прайсу — {som}', useClient: 'В прошлый раз — {som}', dueByPrice: 'Обычный срок по прайсу — {days}', msgRework: 'Взяли на переделку.',
    unpay: 'Отменить оплату', order: 'Заказ № {n}', call: 'Позвонить',
    takePay: 'Принять оплату', paySum: 'Сколько заплатили, сом',
    payHint: 'Сначала закроем готовые работы, старые — первыми. Остаток пойдёт в предоплату.', payDone: 'Записать оплату', paidPart: 'внесено {paid}, осталось {rest}', payments: 'Последние оплаты', paymentFor: 'заказы: {list}',
    undoPay: 'Отменить', undoPayAsk: 'Отменить оплату {som}? Работы снова станут неоплаченными.', unpayAsk: 'Отменить всё, что внесли за заказ № {n}?', msgRest: 'Осталось оплатить — {som}.', billRest: '{price}, осталось {rest}',
    client: 'Клиника', newClient: '+ Новая клиника', name: 'Название клиники', nameHint: 'Врач работает без клиники — впишите его имя.', phone: 'WhatsApp клиники', phoneHint: 'Сюда вы сами отправите сообщение. Tish на этот номер ничего не шлёт.',
    forWhom: 'Для кого', workCard: 'Работа', workN: 'Работа {n}', worksN: 'Работы: {n}', addWork: 'Ещё работа', editWork: 'Изменить: {work}', dropWork: 'Убрать работу', dropWorkAsk: 'Убрать «{work}» из заказа? Если её уже делает техник, с него она снимется.', drop: 'Убрать', noName: 'без названия', whenHow: 'Срок и комментарий', teethHint: 'нажмите на схеме', units: 'единиц: {n}', shadeScale: 'Шкала VITA', plastic: 'Цвет пластмассы', plastics: 'Цвета пластмассы', dueOther: 'Другой день',
    needName: 'Напишите название', needPhone: 'Нужен номер WhatsApp', needWork: 'Выберите или напишите работу',
    labName: 'Название вашей лаборатории', labNameHint: 'Так вы подпишетесь в сообщениях. Спросим один раз.', work: 'Что сделать', workName: 'Название работы', workPlace: 'например, «Коронка из циркония»', pickWork: 'Выберите работу…', otherWork: 'Вписать другую работу', often: 'Частые', allWorks: 'Весь прайс', teeth: 'Зубы', shade: 'Цвет', mark: 'Метка пациента',
    markHint: 'номер карты или инициалы', markOwn: 'Код поставили сами — напишите его на модели. Клиника назвала номер карты или инициалы — впишите их.', dueLabel: 'Срок', tomorrow: 'Завтра', in3: 'Через 3 дня', in7: 'Через неделю', dueAt: 'К какому часу', note: 'Комментарий технику', noteHint: 'Клиника его не видит.', notePlace: 'Например, «край сделать прозрачнее»', qty: 'Количество', each: 'Цена за единицу, сом', eachPer: 'Цена {per}, сом', calc: 'Расчёт', total: 'Итого', optional: 'можно позже',
    save: 'Сохранить', cancel: 'Отмена', seen: 'открывали страницу {date}', notSeen: 'страницу ещё не открывали', inTish: 'Уже в Tish — наряды может присылать сама',
    bill: 'Напомнить об оплате', invite: 'Пригласить в Tish', newLink: 'Новая ссылка', newLinkAsk: 'Прежняя ссылка перестанет открываться. Сделать новую?',
    removeClient: 'Убрать клинику', removeClientAsk: 'Убрать {name} из списка?', failed: 'Не получилось — попробуйте ещё раз.', offline: 'Нет связи с интернетом — попробуйте ещё раз.',
    hello: 'Здравствуйте! Это {lab}.', orderLine: 'Заказ № {n}: {work}.', orderLines: 'Заказ № {n}{mark}.', msgACCEPTED: 'Приняли в работу.', msgIN_WORK: 'Уже в работе.', msgFITTING_READY: 'Готово к примерке.', msgDONE: 'Работа готова, можно забирать.', msgSHIPPED: 'Работу отдали вам.',
    msgDue: 'Срок — {date}.', msgDueAt: 'Срок — {date}, к {time}.', msgPrice: 'Сумма — {som}.', msgLink: 'Все ваши работы у нас: {url}', msgBill: 'Напоминаем об оплате:', msgTotal: 'Всего — {som}.',
    msgInvite: 'Мы ведём ваши заказы в Tish. Подключите клинику — и сможете отправлять наряды нам прямо из карточки пациента и видеть, что готово. Там же запись пациентов и касса, это бесплатно. Откройте страницу и нажмите «Подключить клинику»: {url}',
    pageTitle: 'Ваши работы', pageFrom: 'Лаборатория {lab} · {client}', pageCall: 'Позвонить', pageEmpty: 'Работ сейчас нет', pageDue: 'К оплате', pageReady: 'Готово — можно забрать', msgClient: 'Здравствуйте! Это {client}. ', pageGone: 'Попросите лабораторию прислать новую.', sendPrices: 'Отправить прайс', moreWorks: 'Ещё {n}', labSite: 'Прайс и фото работ',
    pageKeep: 'Сохраните ссылку: состояние работ здесь обновляется само.', promoTitle: 'Отправляйте наряды из карточки пациента', promo: 'В Tish врач выбирает зуб и цвет — наряд сразу у лаборатории {lab}, а вы видите, что готово к приёму. Там же запись пациентов, карта зубов и касса. Бесплатно.',
    otherClinic: 'Другая клиника', doctor: 'Врач', doctorName: 'Имя врача', doctorPlace: 'фамилия, если назвали', noDoctor: 'Не указан', otherDoctor: 'Вписать другого врача', doctors: 'Врачи клиники', allDoctors: 'Все врачи', noDoctorOrders: 'У этого врача заказов пока нет.', pickPlace: 'Название или фамилия врача', inTishList: 'Есть в Tish — нажмите, номер вписывать не нужно',
    pickedHint: 'Клиника увидит заказ у себя в Tish и подтвердит, что вы работаете вместе.',
    linkTitle: 'Связь в Tish', linkMatch: 'Клиника {name} с этим номером есть в Tish. Свяжите — она увидит ваши заказы у себя.', linkIt: 'Связать', linkCancel: 'Не та клиника — отменить',
    linkASKED: 'Ждём ответа клиники {name}. Она видит ваши заказы и ответит, её ли они.', linkJOINED: 'Клиника {name} видит ваши заказы у себя в Tish.', linkDECLINED: 'Клиника {name} ответила, что это не её заказы. Она их не видит — проверьте, ту ли клинику выбрали.',
    msgTishFree: 'Клиника ещё не в Tish? Это бесплатно: запись пациентов, карта зубов, касса, и наши заказы уже там. Зарегистрироваться — по ссылке выше.',
    promoJoin: 'Подключить клинику', promoHave: 'Уже в Tish — добавить лабораторию',
  },
  ky: {
    ACCEPTED: 'Кабыл алынды', IN_WORK: 'Иштелүүдө', FITTING_READY: 'Ченөөгө даяр', DONE: 'Даяр', SHIPPED: 'Берилди',
    working: 'Иштелүүдө', ready: 'Даяр, бериле элек', closed: 'Берилди', unpaid: 'төлөнө элек', paid: 'төлөндү',
    writeACCEPTED: 'Жазуу: кабыл алынды', writeIN_WORK: 'Жазуу: иштелүүдө', writeFITTING_READY: 'Ченөөгө даяр — жазуу', writeDONE: 'Даяр — жазуу', writeSHIPPED: 'Берилди — жазуу',
    told: 'Клиникага жазылды: «{status}», {date}', notTold: 'Бул тууралуу клиникага жазыла элек', message: 'Клиникага билдирүү',
    send: 'WhatsApp’ка жазуу', again: 'Дагы бир жолу жазуу', status: 'Абалы', edit: 'Өзгөртүү', remove: 'Өчүрүү', removeAsk: '№ {n} заказды өчүрөсүзбү? Клиника аны шилтемеден көрбөй калат.',
    rework: 'Кайра жасоого кайтарышты', reworked: 'кайра жасоо', reworkSave: 'Кайра жасоого', unitPrice: '{n} × {som}', byPrice: 'Прайс боюнча', byClient: 'Бул клиникага мурункудай', byOwn: 'Бул клиниканын баасы', useOwn: 'Бул клиниканын баасы — {som}', usePrice: 'Прайс боюнча — {som}', useClient: 'Өткөн жолу — {som}', dueByPrice: 'Прайс боюнча адаттагы мөөнөт — {days}', msgRework: 'Кайра жасоого алдык.',
    unpay: 'Төлөмдү жокко чыгаруу', order: '№ {n} заказ', call: 'Чалуу',
    takePay: 'Төлөм алуу', paySum: 'Канча төлөдү, сом',
    payHint: 'Адегенде даяр жумуштар жабылат, эскилери биринчи. Калганы алдын ала төлөм болот.', payDone: 'Төлөмдү жазуу', paidPart: 'төлөндү {paid}, калды {rest}', payments: 'Акыркы төлөмдөр', paymentFor: 'заказдар: {list}',
    undoPay: 'Жокко чыгаруу', undoPayAsk: '{som} төлөмү жокко чыгарылсынбы? Жумуштар кайра төлөнбөгөн болот.', unpayAsk: '№ {n} заказ үчүн төлөнгөндүн баары жокко чыгарылсынбы?', msgRest: 'Төлөнө турганы — {som}.', billRest: '{price}, калды {rest}',
    client: 'Клиника', newClient: '+ Жаңы клиника', name: 'Клиниканын аталышы', nameHint: 'Дарыгер клиникасыз иштесе — анын атын жазыңыз.', phone: 'Клиниканын WhatsApp’ы', phoneHint: 'Билдирүүнү бул номерге өзүңүз жөнөтөсүз. Tish бул номерге эч нерсе жөнөтпөйт.',
    forWhom: 'Кимге', workCard: 'Жумуш', workN: '{n}-жумуш', worksN: 'Жумуштар: {n}', addWork: 'Дагы жумуш', editWork: 'Өзгөртүү: {work}', dropWork: 'Жумушту алып салуу', dropWorkAsk: '«{work}» заказдан алынсынбы? Аны техник жасап жатса, андан алынат.', drop: 'Алып салуу', noName: 'аталышы жок', whenHow: 'Мөөнөтү жана комментарий', teethHint: 'схемадан басыңыз', units: 'даана: {n}', shadeScale: 'VITA шкаласы', plastic: 'Пластмассанын түсү', plastics: 'Пластмассанын түстөрү', dueOther: 'Башка күн',
    needName: 'Аталышын жазыңыз', needPhone: 'WhatsApp номери керек', needWork: 'Жумушту тандаңыз же жазыңыз',
    labName: 'Лабораторияңыздын аталышы', labNameHint: 'Билдирүүлөрдө ушундай кол коёсуз. Бир гана жолу сурайбыз.', work: 'Эмне жасоо керек', workName: 'Жумуштун аталышы', workPlace: 'мисалы, «Цирконий коронка»', pickWork: 'Жумушту тандаңыз…', otherWork: 'Башка жумушту жазуу', often: 'Көп жасалгандар', allWorks: 'Бардык баалар', teeth: 'Тиштер', shade: 'Түсү', mark: 'Бейтаптын белгиси',
    markHint: 'картанын номери же инициалдар', markOwn: 'Кодду өзүбүз койдук — аны моделге жазыңыз. Клиника картанын номерин же инициалдарды айтса — ошону жазыңыз.', dueLabel: 'Мөөнөтү', tomorrow: 'Эртең', in3: '3 күндөн кийин', in7: 'Бир жумадан кийин', dueAt: 'Саат канчага', note: 'Техникке комментарий', noteHint: 'Клиника аны көрбөйт.', notePlace: 'Мисалы, «чети тунугураак болсун»', qty: 'Саны', each: 'Бир даанасынын баасы, сом', eachPer: 'Баасы {per}, сом', calc: 'Эсеби', total: 'Баары', optional: 'кийин жазса болот',
    save: 'Сактоо', cancel: 'Жокко чыгаруу', seen: 'баракчаны {date} ачкан', notSeen: 'баракчаны ача элек', inTish: 'Tishте бар — наряддарды өзү жөнөтө алат',
    bill: 'Төлөмдү эскертүү', invite: 'Tishке чакыруу', newLink: 'Жаңы шилтеме', newLinkAsk: 'Мурунку шилтеме ачылбай калат. Жаңысын жасайлыбы?',
    removeClient: 'Клиниканы алып салуу', removeClientAsk: '{name} тизмеден алынсынбы?', failed: 'Болгон жок — кайра аракет кылыңыз.', offline: 'Интернет жок — кайра аракет кылыңыз.',
    hello: 'Саламатсызбы! Бул {lab}.', orderLine: '№ {n} заказ: {work}.', orderLines: '№ {n} заказ{mark}.', msgACCEPTED: 'Ишке кабыл алдык.', msgIN_WORK: 'Иштелүүдө.', msgFITTING_READY: 'Ченөөгө даяр.', msgDONE: 'Жумуш даяр, алып кетсеңиз болот.', msgSHIPPED: 'Жумушту сизге бердик.',
    msgDue: 'Мөөнөтү — {date}.', msgDueAt: 'Мөөнөтү — {date}, саат {time}.', msgPrice: 'Суммасы — {som}.', msgLink: 'Биздеги бардык жумуштарыңыз: {url}', msgBill: 'Төлөм жөнүндө эскертебиз:', msgTotal: 'Баары — {som}.',
    msgInvite: 'Заказдарыңызды Tishте жүргүзөбүз. Клиниканы кошуңуз — наряддарды бейтаптын картасынан түз жөнөтүп, эмне даяр экенин көрүп турасыз. Бейтаптарды жазуу жана касса да ошол жерде, акысыз. Баракчаны ачып, «Клиниканы кошуу» басыңыз: {url}',
    pageTitle: 'Сиздин жумуштар', pageFrom: '{lab} лабораториясы · {client}', pageCall: 'Чалуу', pageEmpty: 'Азыр жумуш жок', pageDue: 'Төлөнө турган', pageReady: 'Даяр — алып кетсе болот', msgClient: 'Саламатсызбы! Бул {client}. ', pageGone: 'Лабораториядан жаңысын сураныңыз.', sendPrices: 'Бааларды жөнөтүү', moreWorks: 'Дагы {n}', labSite: 'Баалар жана иштердин сүрөттөрү',
    pageKeep: 'Шилтемени сактап коюңуз: жумуштардын абалы өзү жаңырат.', promoTitle: 'Наряддарды бейтаптын картасынан жөнөтүңүз', promo: 'Tishте дарыгер тишти жана түсүн тандайт — наряд дароо {lab} лабораториясында болот, сиз эмне даяр экенин көрөсүз. Бейтаптарды жазуу, тиш картасы жана касса да ошол жерде. Акысыз.',
    otherClinic: 'Башка клиника', doctor: 'Дарыгер', doctorName: 'Дарыгердин аты', doctorPlace: 'айтышса, фамилиясы', noDoctor: 'Көрсөтүлгөн эмес', otherDoctor: 'Башка дарыгерди жазуу', doctors: 'Клиниканын дарыгерлери', allDoctors: 'Бардык дарыгерлер', noDoctorOrders: 'Бул дарыгердин заказдары азырынча жок.', pickPlace: 'Аталышы же дарыгердин фамилиясы', inTishList: 'Tishте бар — басыңыз, номер жазуунун кереги жок',
    pickedHint: 'Клиника заказды Tishте көрүп, чогуу иштей турганыңарды ырастайт.',
    linkTitle: 'Tishтеги байланыш', linkMatch: 'Бул номери бар {name} клиникасы Tishте бар. Байланыштырыңыз — ал заказдарыңызды өзүндө көрөт.', linkIt: 'Байланыштыруу', linkCancel: 'Башка клиника — жокко чыгаруу',
    linkASKED: '{name} клиникасынын жообун күтүп жатабыз. Ал заказдарыңызды көрүп, өзүнүкүбү же жокпу айтат.', linkJOINED: '{name} клиникасы заказдарыңызды Tishте көрүп турат.', linkDECLINED: '{name} клиникасы бул заказдар өзүнүкү эмес деп жооп берди. Ал аларды көрбөйт — клиниканы туура тандадыңызбы, текшериңиз.',
    msgTishFree: 'Клиникаңыз Tishте жокпу? Бул акысыз: бейтаптарды жазуу, тиш картасы, касса, биздин заказдар да ошол жерде. Катталуу — жогорудагы шилтеме менен.',
    promoJoin: 'Клиниканы кошуу', promoHave: 'Tishте бар — лабораторияны кошуу',
  },
} as const

export const ownText = (lang: LinkLang) => translator<keyof (typeof TEXTS)['ru']>(TEXTS, lang)

/** «Коронка, 36, A2». */
export const workText = (w: Work) => [w.work, w.teeth, w.shade].filter(Boolean).join(', ')

const marked = (text: string, mark?: string) => mark ? `${text} (${mark})` : text

/** «Коронка, 36, A2; Винир, 11 (К-12)» — чтобы врач понял, о какой работе речь. */
export const workLine = (o: Pick<OwnOrder, 'works' | 'mark'>) => marked(o.works.map(workText).join('; '), o.mark)

/** «Коронка, 36, A2 +1 (К-12)» — в тесной строке списка: метка пациента не должна потеряться за второй работой. */
export const workBrief = (o: Pick<OwnOrder, 'works' | 'mark'>) => marked(workText(o.works[0]!) + (o.works.length > 1 ? ` +${o.works.length - 1}` : ''), o.mark)

/** «2 × 6 000 = 12 000 сом» — откуда сумма; одна штука — просто цена, не назвали — ничего. */
export const workSum = (w: Work): string | null => w.unitSom == null ? null
  : (w.units ?? 1) > 1 ? `${w.units} × ${somNumber(w.unitSom)} = ${somText(w.units! * w.unitSom)}` : somText(w.unitSom)

/** Расшифровка говорит больше итога: работ несколько или одна, но не в одной штуке. */
export const hasBreakdown = (works: Work[]) => works.some((w) => w.unitSom != null) && (works.length > 1 || (works[0]!.units ?? 1) > 1)

/** Час из ответа сервера («15:00:00») — как его пишут. */
export const hourOf = (time: string) => time.slice(0, 5)

/** «10 февраля, 15:00». */
export const dueText = (lang: LinkLang, dueOn: string, dueAt?: string) => linkDayText(lang, dueOn) + (dueAt ? `, ${hourOf(dueAt)}` : '')

/** Сколько ещё должны за заказ. */
export const rest = (o: Pick<OwnOrder, 'priceSom' | 'paidSom' | 'paidAt'>) => o.paidAt ? 0 : (o.priceSom ?? 0) - o.paidSom

/** Готовое сообщение клинике о заказе; invite — клиники ещё нет в Tish: внизу строка, что это бесплатно. Срок — пока делаем, сумма — когда готово: раньше времени о деньгах не пишем. */
export function orderMessage(lang: LinkLang, lab: string, o: OwnOrder, status: OwnStatus, url?: string | null, invite = false): string {
  const tr = ownText(lang)
  const done = status === 'DONE' || status === 'SHIPPED'
  const bill = done && o.priceSom && !o.paidAt
  const detailed = bill && hasBreakdown(o.works)
  const several = o.works.length > 1
  return [
    tr('hello', { lab }),
    `${several ? tr('orderLines', { n: o.number, mark: marked('', o.mark) }) : tr('orderLine', { n: o.number, work: workLine(o) })} ${tr(o.rework && status === 'IN_WORK' ? 'msgRework' : `msg${status}`)}`,
    ...(several ? o.works.map((w) => `— ${[workText(w), detailed && workSum(w)].filter(Boolean).join(': ')}`) : []),
    !done && o.dueOn ? o.dueAt ? tr('msgDueAt', { date: linkDayText(lang, o.dueOn), time: hourOf(o.dueAt) }) : tr('msgDue', { date: linkDayText(lang, o.dueOn) }) : '',
    // Расписали по работам — итог нужен и тогда, когда часть уже внесли: иначе остаток не сойдётся со строками
    bill && (detailed || !o.paidSom) ? tr('msgPrice', { som: detailed && !several ? workSum(o.works[0]!)! : somText(o.priceSom!) }) : '',
    bill && o.paidSom ? tr('msgRest', { som: somText(rest(o)) }) : '',
    url ? tr('msgLink', { url }) : '',
    url && invite ? tr('msgTishFree') : '',
  ].filter(Boolean).join('\n')
}

/** Готово или отдано, но не оплачено. */
export const owed = (o: OwnOrder) => (o.status === 'DONE' || o.status === 'SHIPPED') && !o.paidAt && Boolean(o.priceSom)

export function billMessage(lang: LinkLang, lab: string, orders: OwnOrder[], client: OwnClient): string {
  const tr = ownText(lang)
  const list = orders.filter((o) => o.clientId === client.id && owed(o))
  return [`${tr('hello', { lab })} ${tr('msgBill')}`, ...list.map((o) => `№ ${o.number} — ${workLine(o)}: ${o.paidSom ? tr('billRest', { price: somText(o.priceSom!), rest: somText(rest(o)) }) : somText(o.priceSom!)}`),
    tr('msgTotal', { som: somText(client.dueSom) }), client.url ? tr('msgLink', { url: client.url }) : '', client.url && !client.inTish ? tr('msgTishFree') : ''].filter(Boolean).join('\n')
}

export const inviteMessage = (lang: LinkLang, lab: string, url: string) => {
  const tr = ownText(lang)
  return `${tr('hello', { lab })} ${tr('msgInvite', { url })}`
}

/** Кому напоминать: кто должен дольше всех — первым; кому писали в последние три дня — в конце. */
export function debtorsOf(clients: OwnClient[], now = Date.now()): OwnClient[] {
  const recent = (c: OwnClient) => c.remindedAt != null && now - Date.parse(c.remindedAt) < 3 * 86_400_000
  return clients.filter((c) => c.dueSom > 0)
    .sort((a, b) => Number(recent(a)) - Number(recent(b)) || Date.parse(a.dueSince ?? '9999-01-01') - Date.parse(b.dueSince ?? '9999-01-01') || b.dueSom - a.dueSom)
}

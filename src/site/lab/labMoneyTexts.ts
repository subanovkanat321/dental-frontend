import type { Schemas } from '../../api/client'
import { translator, type LinkLang } from '../linkPage'

export type Expense = Schemas['LabMoneyViewsExpense']

/** На что тратит лаборатория — в порядке кнопок. */
export const CATEGORIES: Expense['category'][] = ['MATERIALS', 'RENT', 'EQUIPMENT', 'DELIVERY', 'TAX', 'OTHER']

/** Цены клиник, себестоимость, расходы и итог месяца (V582 бэкенда) — ru/ky. */
const TEXTS = {
  ru: {
    title: 'Цены для клиники', none: 'Всё по общему прайсу', some: 'Своя цена у работ: {n}', set: 'Настроить', pdf: 'Прайс PDF',
    pageHint: 'Впишите цену только там, где она отличается: в новом заказе она подставится сама. Пусто — по общему прайсу.',
    off: 'Скидка на весь прайс', copyFrom: 'Взять цены другой клиники', copyPick: 'Выберите клинику', clear: 'Всё по прайсу', saved: 'Цены сохранены', noPrices: 'Сначала впишите работы в «Прайс».', toPrices: 'Открыть прайс',
    ownTitle: 'Своя цена у клиник', same: 'Одна цена для всех', sameAsk: 'Убрать свои цены клиник за «{name}»? Всем будет общая цена.', sameOk: 'Убрать',
    material: 'Материалы, сом', materialHint: 'Диск, керамика, пластмасса на одну единицу. Клиники этого не видят.',
    costTitle: 'Сколько останется', costHint: 'Видите только вы.', materials: 'Материалы', partly: 'внесены не у всех работ', techs: 'Техникам', again: 'Материалы на переделку', rest: 'Останется', restBare: 'Останется, без материалов', enter: 'Внести в прайсе',
    reason: 'Почему изменилась сумма', reasonHint: 'Останется в истории заказа. Клиника её не видит.', r1: 'Скидка', r2: 'Добавили работу', r3: 'Ошиблись в цене', changes: 'Сумму меняли', noSum: 'без суммы',
    monthLeft: 'Осталось за месяц', monthLeftHint: 'Получено минус выплаты техникам и расходы', expenses: 'Расходы', spent: 'Расходы', leftShort: 'Осталось',
    addExpense: 'Записать расход', noExpenses: 'Аренда, материалы, доставка — запишите, и будет видно, сколько осталось за месяц.', sum: 'Сумма, сом', on: 'Когда', about: 'Комментарий', aboutPh: 'можно не писать', what: 'На что', save: 'Записать', cancel: 'Отмена', drop: 'Удалить расход', dropAsk: 'Удалить расход {som}?', dropOk: 'Удалить', more: 'Ещё {n}',
    MATERIALS: 'Материалы', RENT: 'Аренда', EQUIPMENT: 'Оборудование', DELIVERY: 'Доставка', TAX: 'Налоги', OTHER: 'Другое',
    remindTitle: 'Кому напомнить об оплате', since: 'ждёте с {date}', reminded: 'напоминали {date}',
  },
  ky: {
    title: 'Клиника үчүн баалар', none: 'Баары жалпы баа менен', some: 'Өз баасы бар жумуштар: {n}', set: 'Коюу', pdf: 'Баалар PDF',
    pageHint: 'Баа башкача болгон жерге гана жазыңыз: жаңы заказга өзү коюлат. Бош болсо — жалпы баа.',
    off: 'Бардык бааларга арзандатуу', copyFrom: 'Башка клиниканын бааларын алуу', copyPick: 'Клиниканы тандаңыз', clear: 'Баары жалпы баа менен', saved: 'Баалар сакталды', noPrices: 'Адегенде жумуштарды «Баалар» бөлүмүнө жазыңыз.', toPrices: 'Бааларды ачуу',
    ownTitle: 'Клиникалардын өз баасы', same: 'Баарына бир баа', sameAsk: '«{name}» үчүн клиникалардын өз баалары өчүрүлсүнбү? Баарына жалпы баа болот.', sameOk: 'Өчүрүү',
    material: 'Материалдар, сом', materialHint: 'Бир бирдикке диск, керамика, пластмасса. Клиникалар муну көрбөйт.',
    costTitle: 'Канча калат', costHint: 'Сиз гана көрөсүз.', materials: 'Материалдар', partly: 'бардык жумушта жазылган эмес', techs: 'Техниктерге', again: 'Кайра жасоого материал', rest: 'Калат', restBare: 'Калат, материалсыз', enter: 'Бааларга жазуу',
    reason: 'Сумма эмнеге өзгөрдү', reasonHint: 'Заказдын тарыхында калат. Клиника көрбөйт.', r1: 'Арзандатуу', r2: 'Жумуш кошулду', r3: 'Баадан жаңылдык', changes: 'Сумма өзгөртүлгөн', noSum: 'суммасыз',
    monthLeft: 'Бир айда калды', monthLeftHint: 'Алынганы минус техниктерге төлөм жана чыгымдар', expenses: 'Чыгымдар', spent: 'Чыгымдар', leftShort: 'Калды',
    addExpense: 'Чыгым жазуу', noExpenses: 'Ижара, материалдар, жеткирүү — жазсаңыз, айда канча калганы көрүнөт.', sum: 'Суммасы, сом', on: 'Качан', about: 'Комментарий', aboutPh: 'жазбаса да болот', what: 'Эмнеге', save: 'Жазуу', cancel: 'Жокко чыгаруу', drop: 'Чыгымды өчүрүү', dropAsk: '{som} чыгым өчүрүлсүнбү?', dropOk: 'Өчүрүү', more: 'Дагы {n}',
    MATERIALS: 'Материалдар', RENT: 'Ижара', EQUIPMENT: 'Жабдуулар', DELIVERY: 'Жеткирүү', TAX: 'Салыктар', OTHER: 'Башка',
    remindTitle: 'Төлөмдү кимге эскертүү керек', since: '{date} тартып күтүүдөсүз', reminded: '{date} эскерткенсиз',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const moneyText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

export const pdfHref = (lang: LinkLang, client?: number) => `/web/l/prices.pdf?lang=${lang}${client == null ? '' : `&client=${client}`}`

import type { Schemas } from '../../api/client'
import { translator, type LinkLang } from '../linkPage'

export type Stock = Schemas['LabStockViewsStock']
export type StockItem = Schemas['LabStockViewsItem']
export type StockMove = Schemas['LabStockViewsMove']

/** Склад лаборатории (V585 бэкенда) — ru/ky. */
const TEXTS = {
  ru: {
    title: 'Склад', open: 'Склад', openHint: 'Детали и материалы: остаток, что пора заказать, продажа клиникам.',
    empty: 'На складе пока пусто', emptyHint: 'Запишите винты, абатменты, аналоги, диски — Tish посчитает остаток и подскажет, что пора заказать.',
    add: 'Позиция', addTitle: 'Новая позиция', editTitle: 'Изменить позицию', name: 'Название', namePh: 'Винт M1.6', unit: 'В чём считаем', unitPh: 'шт',
    have: 'Сколько сейчас', min: 'Напомнить, когда останется', minPh: 'можно не писать', sell: 'Цена продажи, сом', sellHint: 'По ней деталь подставится в продажу.',
    save: 'Сохранить', cancel: 'Отмена', edit: 'Изменить', remove: 'Убрать со склада', removeAsk: 'Убрать «{name}» со склада? Продажи и расходы останутся.', removeOk: 'Убрать',
    IN: 'Пришло', OUT: 'Взяли', COUNT: 'Пересчитать', SALE: 'Продажа', counted: 'Пересчёт', items: 'Позиции', low: 'заканчивается', none: 'нет', price: 'цена {som}',
    qty: 'Сколько', real: 'Сколько на самом деле', paid: 'Отдали за всё, сом', paidHint: 'Запишется в «Расходы» как материалы. Не писать — не запишется.', note: 'Заметка', notePh: 'можно не писать',
    moves: 'Что было', noMoves: 'Здесь появится, что пришло, взяли и продали.', undo: 'Отменить', undoAsk: 'Отменить запись «{what}»?', undoSpent: 'Расход {som} тоже удалится.', no: 'Нет', more: 'Ещё {n}', toOrder: 'Открыть заказ',
    sellTitle: 'Продать клинике', sellBtn: 'Продать', what: 'Что продаёте', each: 'Цена за единицу', line: 'Ещё позиция', dropLine: 'Убрать строку', total: 'Итого', left: 'есть {n}', client: 'Клиника', newClient: '+ Новая клиника',
    clientName: 'Клиника или врач', phone: 'WhatsApp клиники', labName: 'Название вашей лаборатории', sold: 'Продано. Сумма — в долге клиники, оплату отметите в заказе.',
    find: 'Найти на складе', nothing: 'Ничего не нашлось',
    enough: 'хватит примерно на {n} — по норме прайса', lot: 'партия {lot}', lotLabel: 'Партия', lotPh: 'с упаковки, можно не писать', byNorm: 'По норме', order: '№ {n}',
    norms: 'Списывать со склада', normsHint: 'Заказ готов — материал спишется сам. Например, один диск — на 20 зубов.', normAdd: 'Материал', normItem: 'Материал со склада', normQty: '{name}: сколько уходит', normWorks: '{name}: на сколько работ',
    normOn: 'на', normUNIT: 'зубов', normJAW: 'челюстей', normWORK: 'работ',
  },
  ky: {
    title: 'Кампа', open: 'Кампа', openHint: 'Тетиктер жана материалдар: калдык, эмне заказ кылуу керек, клиникага сатуу.',
    empty: 'Кампа азырынча бош', emptyHint: 'Винт, абатмент, аналог, дисктерди жазыңыз — Tish калдыкты эсептеп, эмне заказ кылуу керегин айтат.',
    add: 'Позиция', addTitle: 'Жаңы позиция', editTitle: 'Позицияны өзгөртүү', name: 'Аталышы', namePh: 'Винт M1.6', unit: 'Эмне менен эсептейбиз', unitPh: 'даана',
    have: 'Азыр канча', min: 'Канча калганда эскертүү', minPh: 'жазбаса да болот', sell: 'Сатуу баасы, сом', sellHint: 'Сатууга ушул баа коюлат.',
    save: 'Сактоо', cancel: 'Жокко чыгаруу', edit: 'Өзгөртүү', remove: 'Кампадан алып салуу', removeAsk: '«{name}» кампадан алынсынбы? Сатуулар жана чыгымдар калат.', removeOk: 'Алуу',
    IN: 'Келди', OUT: 'Алдык', COUNT: 'Кайра саноо', SALE: 'Сатуу', counted: 'Кайра санадык', items: 'Позициялар', low: 'түгөнүп баратат', none: 'жок', price: 'баасы {som}',
    qty: 'Канча', real: 'Чындыгында канча', paid: 'Баарына төлөдүк, сом', paidHint: '«Чыгымдарга» материал болуп жазылат. Жазбасаңыз — жазылбайт.', note: 'Эскертүү', notePh: 'жазбаса да болот',
    moves: 'Эмне болду', noMoves: 'Бул жерде эмне келгени, алынганы жана сатылганы көрүнөт.', undo: 'Кайтаруу', undoAsk: '«{what}» жазуусу жокко чыгарылсынбы?', undoSpent: '{som} чыгым да өчөт.', no: 'Жок', more: 'Дагы {n}', toOrder: 'Заказды ачуу',
    sellTitle: 'Клиникага сатуу', sellBtn: 'Сатуу', what: 'Эмне сатасыз', each: 'Бирөөнүн баасы', line: 'Дагы позиция', dropLine: 'Сапты алып салуу', total: 'Баары', left: '{n} бар', client: 'Клиника', newClient: '+ Жаңы клиника',
    clientName: 'Клиника же дарыгер', phone: 'Клиниканын WhatsApp’ы', labName: 'Лабораторияңыздын аталышы', sold: 'Сатылды. Сумма клиниканын карызында, төлөмдү заказдан белгилейсиз.',
    find: 'Кампадан издөө', nothing: 'Эч нерсе табылган жок',
    enough: 'болжол менен {n} жумушка жетет — баалардагы норма боюнча', lot: 'партия {lot}', lotLabel: 'Партия', lotPh: 'таңгактан, жазбаса да болот', byNorm: 'Норма боюнча', order: '№ {n}',
    norms: 'Кампадан эсептен чыгаруу', normsHint: 'Заказ даяр болгондо материал өзү чыгарылат. Мисалы, бир диск — 20 тишке.', normAdd: 'Материал', normItem: 'Кампадагы материал', normQty: '{name}: канча кетет', normWorks: '{name}: канча жумушка',
    normOn: '—', normUNIT: 'тишке', normJAW: 'жаакка', normWORK: 'жумушка',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const stockText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

export const isLow = (i: StockItem) => i.minQty != null && i.qty <= i.minQty

/** Сначала то, что пора заказать. */
export const byNeed = (items: readonly StockItem[]) => [...items].sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name, 'ru'))

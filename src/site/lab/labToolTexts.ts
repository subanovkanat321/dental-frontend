import type { Schemas } from '../../api/client'
import { translator, type LinkLang } from '../linkPage'

export type Recipe = Schemas['LabRecipeViewsRecipe']
export type RecipeKind = Recipe['kind']
export type RecipeDraft = Schemas['LabRecipeViewsDraft']

/** «Инструменты» лаборатории (V601 бэкенда) — ru/ky. Чисел здесь нет: их берут с упаковки, у каждой марки свои. */
const TEXTS = {
  ru: {
    title: 'Инструменты', sub: 'Впишите цифры с упаковки один раз — дальше Tish считает сам.',
    MIX: 'Порошок и жидкость', METAL: 'Металл по воску', FIRE: 'Программы печи',
    mixHint: 'Гипс, паковка, пластмасса: взвесили порошок — видно, сколько жидкости.', metalHint: 'Взвесили восковую модель — видно, сколько металла плавить.', fireHint: 'Режимы обжига — под рукой у всех техников.',
    add: 'Добавить', edit: 'Изменить', editName: 'Изменить: {name}', save: 'Сохранить', cancel: 'Отмена', remove: 'Удалить', removeAsk: 'Удалить «{name}»?', from: 'от «{lab}»', fromLab: 'от лаборатории',
    name: 'Название', namePh_MIX: 'Гипс 4 класса', namePh_METAL: 'Сплав КХС', namePh_FIRE: 'Глазурь на цирконий',
    ratio_MIX: 'Мл жидкости на 100 г', ratio_METAL: 'Граммов металла на 1 г воска', spare: 'Прибавить на литник, г', spareHint: 'можно не писать',
    start: 'Начальная, °C', dry: 'Сушка, мин', rate: 'Нагрев, °C в минуту', end: 'Конечная, °C', hold: 'Держать, мин', vacuum: 'С вакуумом', note: 'Заметка', notePh: 'Что получилось, поправка на вашу печь',
    grams: 'Порошок, г', wax: 'Воск, г', gramsOf: '{name}: порошок, г', waxOf: '{name}: воск, г', ml: '{n} мл', g: '{n} г',
    per_MIX: '{n} мл на 100 г', per_METAL: '{n} г на 1 г воска', plus: '+ {n} г на литник',
    drying: 'сушка {n} мин', rising: '{n}°/мин', vac: 'вакуум', holding: 'держать {n} мин', takes: '≈ {n} мин · поставить сейчас — готово к {time}', takesLong: '≈ {h} ч {n} мин · поставить сейчас — готово к {time}',
  },
  ky: {
    title: 'Куралдар', sub: 'Таңгактагы сандарды бир жолу жазыңыз — андан ары Tish өзү эсептейт.',
    MIX: 'Порошок жана суюктук', METAL: 'Мом боюнча металл', FIRE: 'Меш программалары',
    mixHint: 'Гипс, паковка, пластмасса: порошокту тартсаңыз — канча суюктук керек экени көрүнөт.', metalHint: 'Мом моделин тартсаңыз — канча металл эритүү керек экени көрүнөт.', fireHint: 'Күйгүзүү режимдери бардык техниктердин колунда.',
    add: 'Кошуу', edit: 'Өзгөртүү', editName: 'Өзгөртүү: {name}', save: 'Сактоо', cancel: 'Жокко чыгаруу', remove: 'Өчүрүү', removeAsk: '«{name}» өчүрүлсүнбү?', from: '«{lab}» жазган', fromLab: 'лаборатория жазган',
    name: 'Аталышы', namePh_MIX: '4-класстагы гипс', namePh_METAL: 'КХС эритмеси', namePh_FIRE: 'Цирконийге глазурь',
    ratio_MIX: '100 г үчүн канча мл суюктук', ratio_METAL: '1 г момго канча грамм металл', spare: 'Литникке кошуу, г', spareHint: 'жазбаса да болот',
    start: 'Баштапкы, °C', dry: 'Кургатуу, мүн', rate: 'Ысытуу, мүнөтүнө °C', end: 'Акыркы, °C', hold: 'Кармоо, мүн', vacuum: 'Вакуум менен', note: 'Эскертүү', notePh: 'Эмне чыкты, мешиңизге оңдоо',
    grams: 'Порошок, г', wax: 'Мом, г', gramsOf: '{name}: порошок, г', waxOf: '{name}: мом, г', ml: '{n} мл', g: '{n} г',
    per_MIX: '100 г үчүн {n} мл', per_METAL: '1 г момго {n} г', plus: '+ литникке {n} г',
    drying: 'кургатуу {n} мүн', rising: 'мүнөтүнө {n}°', vac: 'вакуум', holding: 'кармоо {n} мүн', takes: '≈ {n} мүн · азыр койсоңуз — {time} даяр', takesLong: '≈ {h} с {n} мүн · азыр койсоңуз — {time} даяр',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const toolText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

/** «1,4» и «1.4» — одно и то же; пусто или не число — null. */
export const numberOf = (text: string): number | null => {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Number(t) : null
}
/** До десятых и с запятой — как на весах. */
export const shortNumber = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
/** Как вписали: 8.76 → «8,76». */
export const asWritten = (n: number | null | undefined) => n == null ? '' : String(n).replace('.', ',')
/** Поле числа: только цифры и одна запятая. */
export const numeric = (text: string) => text.replace(/[^\d.,]/g, '').replace(/^([^.,]*[.,]?)(.*)$/, (_, a: string, b: string) => a + b.replace(/[.,]/g, '')).slice(0, 7)

/** MIX — мл жидкости на столько порошка, METAL — граммы металла на столько воска. */
export const needed = (r: Recipe, amount: number): number => r.kind === 'MIX' ? amount * (r.ratio ?? 0) / 100 : amount * (r.ratio ?? 0) + (r.spareG ?? 0)

/** Сколько минут идёт программа: сушка, нагрев и выдержка. Остывание у каждой печи своё — его не считаем. */
export const fireMinutes = (r: Recipe) => Math.round((r.dryMin ?? 0) + ((r.endC ?? 0) - (r.startC ?? 0)) / (r.rateC ?? 1) + (r.holdMin ?? 0))

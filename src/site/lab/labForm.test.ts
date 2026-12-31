import { labClient, labOrder, labPrice } from '../../test/lab'
import type { Own } from './labData'
import { doctorsOf } from './labDoctors'
import { newMark } from './labMark'
import { workGroups } from './labWorkGroups'

/** Что форма заказа подставляет сама: метка пациента, врачи клиники, список работ. Имена вымышленные. */
const own = (over: Partial<Own>): Own => ({ clients: [], orders: [], prices: [], payments: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, ...over })

test('Метка — буква и три цифры, без «П» (это код пациента у клиник Tish); занятая не повторяется', () => {
  expect(newMark([], () => 0)).toBe('А-100')
  expect(newMark([], () => 0.999999)).toBe('Т-999')
  for (let i = 0; i < 200; i++) expect(newMark([])).toMatch(/^[АБВГДЕКМНРСТ]-[1-9]\d\d$/)
  // Та же случайность, а метка уже на полке — берём следующую; регистр и пробелы не обманут
  expect(newMark(['а-100 ', 'А-101', undefined], () => 0)).toBe('А-102')
  // С конца — по кругу
  expect(newMark(['Т-999'], () => 0.999999)).toBe('А-100')
})

test('Врачи клиники: сначала те, кого знает Tish, потом вписанные в заказах, без повторов и без чужих', () => {
  const world = own({
    clients: [labClient({ id: 3, doctors: ['Пробный Азамат', 'Образцова Жылдыз'] }), labClient({ id: 4 })],
    orders: [labOrder({ clientId: 3, doctor: 'Вымышленный Тимур' }), labOrder({ id: 10, clientId: 3, doctor: 'Пробный Азамат' }), labOrder({ id: 11, clientId: 4, doctor: 'Чужой Врач' }), labOrder({ id: 12, clientId: 3 })],
  })
  expect(doctorsOf(world, 3)).toEqual(['Пробный Азамат', 'Образцова Жылдыз', 'Вымышленный Тимур'])
  expect(doctorsOf(world, 4)).toEqual(['Чужой Врач'])
  expect(doctorsOf(world, null)).toEqual([])
})

test('Работы списком: прайса нет — обычные и те, что уже записывали; есть — по разделам с ценой', () => {
  expect(workGroups(own({ orders: [labOrder({ works: [{ work: 'Балка', units: 1 }] })] }), 'ru')).toEqual([{ works: ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа', 'Балка'].map((name) => ({ name })) }])
  const some = own({ prices: [labPrice('Коронка', 6000, 5, undefined, { section: 'Несъёмные' }), labPrice('Бюгель', undefined, 9, undefined, { section: 'Съёмные' })] })
  expect(workGroups(some, 'ru')).toEqual([{ title: 'Несъёмные', works: [{ name: 'Коронка', som: 6000 }] }, { title: 'Съёмные', works: [{ name: 'Бюгель', som: undefined }] }])
  // Один раздел — заголовок лишний
  expect(workGroups(own({ prices: [labPrice('Коронка', 6000)] }), 'ru')).toEqual([{ title: undefined, works: [{ name: 'Коронка', som: 6000 }] }])
})

test('Прайс длинный — сверху «Частые»: то, что делали не раз, чаще — выше', () => {
  const prices = ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа', 'Балка', 'Шина', 'Модель'].map((n) => labPrice(n, 1000))
  const orders = ['Капа', 'Мост', 'Капа', 'мост', 'Капа', 'Винир'].map((work, i) => labOrder({ id: i, works: [{ work, units: 1 }] }))
  const groups = workGroups(own({ prices, orders }), 'ru')
  expect(groups.map((g) => g.title)).toEqual(['Частые', 'Весь прайс'])
  expect(groups[0]!.works.map((w) => w.name)).toEqual(['Капа', 'Мост'])
  expect(groups[1]!.works).toHaveLength(9)
  // Короткий прайс и так весь перед глазами
  expect(workGroups(own({ prices: prices.slice(0, 8), orders }), 'ru').map((g) => g.title)).toEqual([undefined])
})

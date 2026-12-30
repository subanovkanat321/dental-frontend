import { labClient, labOrder, tishClinic } from '../../test/lab'
import { allWorks, isLab, narrowed, nextStage, shows, unpaid, weekLoad, whenOf, withStage, type LabData } from './labData'

const TODAY = '2026-11-11'
const cabinet = (over: Partial<LabData['cabinet']> = {}): LabData['cabinet'] => ({ labPhone: '996700000971', notified: true, technician: false, team: false, support: false, role: 'OWNER', money: true, paid: false, clinics: [], ...over })
const own = (over: Partial<LabData['own']> = {}): LabData['own'] => ({ labName: 'Проба-Лаб', clients: [labClient()], orders: [], money: { dueSom: 0, monthSom: 0, workingSom: 0 }, payments: [], prices: [], ...over })

const clinics = [tishClinic(5, 'Клиника-А', [
  { number: 21, work: 'Мост', shade: 'A3', doctorName: 'Эрмек Лабов', dueOn: '2026-11-09', makers: 'Азамат ✓' },
  { number: 22, status: 'DONE', dueOn: '2026-11-08' },
  { number: 23, status: 'IN_WORK', received: true, dueOn: '2026-11-01' },
  { number: 24, status: 'SENT' },
])]
const orders = [labOrder({ dueOn: '2026-11-12' }), labOrder({ id: 10, number: 5, clientId: 99 })]

test('Свои заказы и наряды клиник Tish — одним списком по сроку; незнакомая отметка — «Новый», полученное клиникой — «Отдано»', () => {
  const works = allWorks(cabinet({ clinics }), own({ orders }))
  // Заказа клиники, которой нет в списке, не показываем: открывать её было бы некуда
  expect(works.map((w) => [w.number, w.stage])).toEqual([[23, 'SHIPPED'], [22, 'DONE'], [21, 'NEW'], [4, 'ACCEPTED'], [24, 'NEW']])
  expect(works[2]).toMatchObject({ key: 'tish-5-21', clinic: 'Клиника-А', work: 'Мост · A3', doctor: 'Эрмек Лабов', href: '#/orders/tish/5/21', clinicHref: '#/clinics/tish/5' })
  expect(works[3]).toMatchObject({ key: 'own-9', clinic: 'Улыбка', work: 'Коронка, 36, A2 (К-12)', href: '#/orders/own/9', clinicHref: '#/clinics/own/3' })
})

test('Когда сдавать: просрочено, сегодня, завтра, неделя — до шестого дня, дальше — позже', () => {
  const when = ['2026-11-10', TODAY, '2026-11-12', '2026-11-13', '2026-11-17', '2026-11-18', undefined].map((d) => whenOf(d, TODAY))
  expect(when).toEqual(['late', 'today', 'tomorrow', 'week', 'week', 'later', 'none'])
})

test('Неделя вперёд считает только то, что ещё делают', () => {
  const works = allWorks(cabinet(), own({ orders: [labOrder({ dueOn: TODAY }), labOrder({ id: 10, dueOn: TODAY, status: 'DONE' }), labOrder({ id: 11, dueOn: '2026-11-17' }), labOrder({ id: 12, dueOn: '2026-11-18' })] }))
  expect(weekLoad(works, TODAY).map((d) => d.n)).toEqual([1, 0, 0, 0, 0, 0, 1])
})

test('Фильтры: просрочено — без готового; клиника, техник, день и слова запроса — вместе', () => {
  const works = allWorks(cabinet({ clinics }), own({ orders }))
  const numbers = (list: typeof works) => list.map((w) => w.number)
  expect(numbers(works.filter((w) => shows(w, 'late', TODAY)))).toEqual([21])
  expect(numbers(works.filter((w) => shows(w, undefined, TODAY)))).toEqual([22, 21, 4, 24])
  expect(numbers(works.filter((w) => shows(w, 'DONE', TODAY)))).toEqual([22])
  expect(works.filter((w) => shows(w, 'all', TODAY))).toHaveLength(5)
  expect(numbers(narrowed(works, { clinic: 'own-3' }))).toEqual([4])
  expect(numbers(narrowed(works, { tech: 'Азамат' }))).toEqual([21])
  expect(narrowed(works, { tech: 'Азам' })).toEqual([])
  expect(numbers(narrowed(works, { day: '2026-11-09' }))).toEqual([21])
  expect(numbers(narrowed(works, { q: 'клиника-а №21' }))).toEqual([21])
  expect(numbers(narrowed(works, { q: 'лабов мост' }))).toEqual([21])
  expect(narrowed(works, { q: 'мост', clinic: 'own-3' })).toEqual([])
})

test('Следующий шаг: новый — принять, в работе — готово, готовое — отдать', () => {
  expect((['NEW', 'ACCEPTED', 'IN_WORK', 'FITTING_READY', 'DONE', 'SHIPPED'] as const).map((stage) => nextStage({ stage }))).toEqual(['ACCEPTED', 'DONE', 'DONE', 'DONE', 'SHIPPED', null])
})

test('Новое состояние видно сразу — только у этой работы', () => {
  const data: LabData = { cabinet: cabinet({ clinics }), own: own({ orders }), techs: [], mine: null }
  const works = allWorks(data.cabinet, data.own)
  const tish = withStage(data, works.find((w) => w.number === 21)!, 'ACCEPTED')
  expect(tish.cabinet.clinics[0]!.board.orders.map((o) => o.status)).toEqual(['ACCEPTED', 'DONE', 'IN_WORK', 'SENT'])
  expect(tish.own).toBe(data.own)
  const mine = withStage(data, works.find((w) => w.number === 4)!, 'DONE')
  expect(mine.own.orders.map((o) => o.status)).toEqual(['DONE', 'ACCEPTED'])
  expect(mine.cabinet).toBe(data.cabinet)
})

test('Кабинет лаборатории — если есть клиники или техники; сколько клиника может внести — за всё неоплаченное', () => {
  // Ещё ничего не завёл — кабинет лаборатории целиком; только техник — его задания
  expect(isLab(cabinet())).toBe(true)
  expect(isLab(cabinet({ technician: true }))).toBe(false)
  expect(isLab(cabinet({ team: true }))).toBe(true)
  expect(isLab(cabinet({ clinics }))).toBe(true)
  const list = [labOrder({ status: 'DONE', paidSom: 1000 }), labOrder({ id: 10, priceSom: 2000 }), labOrder({ id: 11, paidAt: '2026-11-01T05:00:00Z' }), labOrder({ id: 12, clientId: 8 })]
  expect(unpaid(own({ orders: list }), 3)).toBe(7000)
})

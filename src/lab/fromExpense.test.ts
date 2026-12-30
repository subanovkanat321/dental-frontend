import type { Schemas } from '../api/client'
import { forTechnician, matchOf, teethIn, withoutWork, worksIn } from './fromExpense'

test('расход на техника — по статье: готовая и свои', () => {
  expect(['Зуботехническая лаборатория', 'Техник', 'лаборатория Дент'].every(forTechnician)).toBe(true)
  expect([undefined, 'Материалы', 'Аренда', 'Лабораторные анализы', 'Ремонт техники', 'Сантехник'].some(forTechnician)).toBe(false)
})

test.each([
  ['24 зуба м.к', [{ kind: 'CROWN', kindNote: 'металлокерамика', teeth: '24' }]],
  ['мк 36', [{ kind: 'CROWN', kindNote: 'металлокерамика', teeth: '36' }]],
  ['26 м/к', [{ kind: 'CROWN', kindNote: 'металлокерамика', teeth: '26' }]],
  ['Коронка 11, 21 цирконий', [{ kind: 'CROWN', kindNote: 'цирконий', teeth: '11, 21' }]],
  ['цирк. 46 на имплант', [{ kind: 'CROWN', kindNote: 'цирконий, на импланте', teeth: '46' }]],
  ['коронка на имплант 46 e.max', [{ kind: 'CROWN', kindNote: 'E-max, на импланте', teeth: '46' }]],
  ['мост 14-16', [{ kind: 'BRIDGE', kindNote: undefined, teeth: '14, 15, 16' }]],
  ['мост с 13 по 23 м.к', [{ kind: 'BRIDGE', kindNote: 'металлокерамика', teeth: '11, 12, 13, 21, 22, 23' }]],
  ['съемный верх, нейлон', [{ kind: 'DENTURE', kindNote: 'нейлоновый', teeth: '' }]],
  ['бюгель низ', [{ kind: 'DENTURE', kindNote: 'бюгельный', teeth: '' }]],
  ['культевая вкладка 24', [{ kind: 'INLAY', kindNote: 'культевая', teeth: '24' }]],
  ['винир 11 21 имакс', [{ kind: 'VENEER', kindNote: 'E-max', teeth: '11, 21' }]],
  ['капа', [{ kind: 'SPLINT', kindNote: undefined, teeth: '' }]],
  ['коронка + вкладка 36 цирконий', [{ kind: 'CROWN', kindNote: 'цирконий', teeth: '36' }, { kind: 'INLAY', kindNote: undefined, teeth: '36' }]],
  ['пластинка верх', [{ kind: 'ORTHO', kindNote: 'Пластинка съёмная, верх', teeth: '' }]],
  ['капа ретенционная н/ч', [{ kind: 'ORTHO', kindNote: 'Капа-ретейнер, низ', teeth: '' }]],
  // Зуб есть, а что за работа — не сказано: вид выберет врач
  ['за 16 зуб', [{ kind: undefined, kindNote: undefined, teeth: '16' }]],
  ['технику отдала', []],
  ['', []],
])('«%s»', (comment, works) => {
  expect(worksIn(comment)).toEqual(works)
})

test('зубы в тексте: диапазон соседних — все, через полрта — два; суммы, даты и количество — не зубы', () => {
  expect(teethIn('14-16')).toEqual([14, 15, 16])
  expect(teethIn('16-26')).toEqual([16, 26])
  expect(teethIn('36-46 коронки')).toEqual([36, 46])
  expect(teethIn('11.12')).toEqual([11, 12])
  expect(teethIn('оплата 28.12, зуб 47')).toEqual([47])
  expect(teethIn('28.12.2026 — 15 000 сом, 12 шт, 0.75 мм, 21 декабря')).toEqual([])
  expect(teethIn('55, 65 молочные; 19 и 90 — нет таких')).toEqual([55, 65])
  expect(teethIn('1645')).toEqual([])
})

const paid = (id: number, extra: Partial<Schemas['ExpensesExpense']> = {}): Schemas['ExpensesExpense'] =>
  ({ id, amountSom: 2700, category: 'Зуботехническая лаборатория', comment: '24 зуба м.к', repeatMonthly: false, fromCash: false, ...extra })
const work = (id: number, teeth: string, extra: Partial<Schemas['LabOrderView']> = {}): Schemas['LabOrderView'] => ({
  id, patientId: 10, patientName: 'Бакыт Тестов', doctorId: 1, doctorName: 'Айгерим Садыкова', kind: 'CROWN', teeth, work: `Коронка ${teeth}`,
  sentOn: '2026-11-04', dueOn: '2026-11-14', status: 'SENT', reworkCount: 0, unread: 0, overdue: false, paid: false, canMoney: true, canDelete: true,
  createdAt: '2026-11-04T05:00:00Z', number: id, patientCode: 'П-0001', works: [{ kind: 'CROWN', teeth, quantity: 1, work: `Коронка ${teeth}` }], ...extra,
})

test('расходы без работы: на техника и ни с одной работой не связанные; работы не загрузились — никого не зовём', () => {
  const list = [paid(1), paid(2), paid(3, { category: 'Доставка' })]
  expect(withoutWork(list, [work(9, '24', { expenseId: 2 })]).map((x) => x.id)).toEqual([1])
  expect(withoutWork(list, undefined)).toEqual([])
  expect(withoutWork(undefined, [])).toEqual([])
})

test('работа уже записана без расхода: по сумме, нет такой — без суммы и с тем же зубом; не ясно — не угадываем', () => {
  const same = work(1, '24', { priceSom: 2700 })
  expect(matchOf(paid(5), [work(2, '24'), same])?.id).toBe(1)
  // Сумму назвала лаборатория — тоже та же работа
  expect(matchOf(paid(5), [work(2, '36', { labPriceSom: 2700 })])?.id).toBe(2)
  // Две с одной суммой — решает зуб
  expect(matchOf(paid(5), [work(3, '26', { priceSom: 2700 }), same])?.id).toBe(1)
  expect(matchOf(paid(5, { comment: undefined }), [work(3, '26', { priceSom: 2700 }), same])).toBeUndefined()
  // Без суммы — только если зуб тот же (или зуба в комментарии нет, а работа одна)
  expect(matchOf(paid(5), [work(4, '26')])).toBeUndefined()
  expect(matchOf(paid(5), [work(4, '24')])?.id).toBe(4)
  expect(matchOf(paid(5, { comment: 'технику' }), [work(4, '26')])?.id).toBe(4)
  // У работы уже свой расход или другая сумма — это не она
  expect(matchOf(paid(5), [{ ...same, expenseId: 8 }, work(6, '24', { priceSom: 2000 })])).toBeUndefined()
})

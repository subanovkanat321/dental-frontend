import { forTechnician, teethIn, worksIn } from './fromExpense'

test('расход на техника — по статье: готовая и свои', () => {
  expect(['Зуботехническая лаборатория', 'Техник', 'лаборатория Дент'].every(forTechnician)).toBe(true)
  expect([undefined, 'Материалы', 'Аренда'].some(forTechnician)).toBe(false)
})

test.each([
  ['16 зуба м.к', [{ kind: 'CROWN', kindNote: 'металлокерамика', teeth: '16' }]],
  ['мк 36', [{ kind: 'CROWN', kindNote: 'металлокерамика', teeth: '36' }]],
  ['26 м/к', [{ kind: 'CROWN', kindNote: 'металлокерамика', teeth: '26' }]],
  ['Коронка 11, 21 цирконий', [{ kind: 'CROWN', kindNote: 'цирконий', teeth: '11, 21' }]],
  ['цирк. 46 на имплант', [{ kind: 'CROWN', kindNote: 'цирконий', teeth: '46' }]],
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

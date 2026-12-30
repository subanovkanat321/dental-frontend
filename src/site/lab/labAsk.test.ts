import { labClient, labOrder, tishClinic } from '../../test/lab'
import { answer, askedDay, orderDraftHref, type AskWorld } from './labAsk'
import { allWorks, type LabData, type Tech } from './labData'
import { stageName } from './labAppTexts'

// Среда, 11 ноября
const today = '2026-11-11'
const price = (id: number, name: string) => ({ id, name, per: 'UNIT', since: '2026-01-01T00:00:00Z', stages: [] }) as unknown as LabData['own']['prices'][number]
const own: LabData['own'] = {
  labName: 'Проба-Лаб', money: { dueSom: 15000, monthSom: 42000, months: [] } as unknown as LabData['own']['money'], payments: [], stockLow: 2,
  clients: [labClient({ dueSom: 5000 }), labClient({ id: 4, name: 'Стоматология «Белый клык»', dueSom: 10000 }), labClient({ id: 6, name: 'Доктор Образцова', dueSom: 0 })],
  prices: [price(1, 'Коронка металлокерамическая'), price(2, 'Коронка циркониевая'), price(3, 'Винир E.max')],
  orders: [labOrder({ dueOn: today }), labOrder({ id: 10, number: 5, clientId: 4, dueOn: '2026-11-13' }), labOrder({ id: 11, number: 6, dueOn: '2026-11-08' }), labOrder({ id: 12, number: 7, status: 'DONE', dueOn: '2026-11-08' })],
}
const cabinet = { clinics: [tishClinic(5, 'Клиника Арча', [{ number: 21, status: 'IN_WORK', dueOn: '2026-11-12' }, { number: 24, status: 'SENT' }])] } as unknown as LabData['cabinet']
const tech = (id: number, name: string, open: number, overdue = 0) => ({ id, name, open, overdue, role: 'TECHNICIAN' }) as Tech
const world = (over: Partial<AskWorld> = {}): AskWorld => ({ lang: 'ru', works: allWorks(cabinet, own), own, techs: [tech(1, 'Азамат Пробный', 3, 1), tech(2, 'Нурия Пробная', 0)], today, money: true, stage: (w) => stageName('ru', w.stage), ...over })
const say = (q: string, over?: Partial<AskWorld>) => answer(q, world(over)).say.replace(/[\u00a0\u202f]/g, ' ')
const numbers = (q: string) => answer(q, world()).works?.map((w) => w.number)

test.each([
  ['Что сдать сегодня?', 'Сдать сегодня: 1. Ещё просрочено: 1.', [4]],
  ['что у нас срочного', 'Сдать сегодня: 1. Ещё просрочено: 1.', [4]],
  ['что сдаём завтра', 'Сдать завтра: 1.', [21]],
  ['что к пятнице', 'Сдать 13 ноября: 1.', [5]],
  ['что сдать 20 ноября', '20 ноября: сдавать нечего.', []],
  ['что на этой неделе', 'Сдать за неделю: 3. Ещё просрочено: 1.', [4, 21, 5]],
  ['какие заказы просрочены', 'Просрочено: 1.', [6]],
  ['что готово и не отдано', 'Готово, но не отдано: 1.', [7]],
  ['есть новые наряды?', 'Новые наряды: 1.', [24]],
  ['что делаем для Белого клыка', 'Стоматология «Белый клык». В работе: 1.', [5]],
  ['заказы Арчи', 'Клиника Арча. В работе: 2.', [21, 24]],
])('%s', (q, expected, list) => {
  expect(say(q)).toBe(expected)
  expect(numbers(q)).toEqual(list)
})

test('Где заказ — по номеру: состояние и срок; нет такого — так и говорим', () => {
  expect(say('где заказ № 5')).toBe('Заказ № 5, Стоматология «Белый клык»: принят. Срок — 13 ноября.')
  expect(numbers('номер 21')).toEqual([21])
  expect(say('заказ 999')).toBe('Заказа № 999 нет.')
})

test('Долги и деньги — только тем, кто видит суммы', () => {
  expect(say('кто нам должен')).toBe('Вам должны 15 000 сом. Больше всех — Стоматология «Белый клык», 10 000 сом.')
  expect(say('сколько должна Улыбка')).toBe('Улыбка — долг 5 000 сом.')
  expect(say('Образцова должна?')).toBe('Доктор Образцова — долга нет.')
  expect(say('сколько получили в этом месяце')).toBe('В этом месяце получено 42 000 сом.')
  for (const q of ['кто должен', 'сколько должна Улыбка', 'сколько заработали']) expect(say(q, { money: false })).toBe('Суммы видит руководитель лаборатории.')
})

test('Техники и склад', () => {
  expect(say('кто свободен')).toBe('Сейчас без работы: Нурия Пробная.')
  expect(say('сколько работы у Азамата')).toBe('Азамат Пробный — в работе: 3. Просрочено: 1.')
  expect(say('кто из техников свободен', { techs: [tech(1, 'Азамат', 3), tech(2, 'Нурия', 2)] })).toBe('Свободных нет. Меньше всех работы у техника Нурия: 2.')
  expect(say('что заканчивается на складе')).toBe('Заканчивается на складе позиций: 2.')
})

const draft = (q: string) => Object.fromEntries(new URLSearchParams(orderDraftHref(q, own, today).split('?')[1]))
test('Запиши заказ: клиника, работа из прайса, зубы, цвет и срок — в форму; сохраняет человек', () => {
  expect(answer('Запиши заказ для Улыбки: коронка 36, цвет A2, к пятнице', world()).go).toMatch(/^#\/orders\/new\?/)
  expect(draft('Запиши заказ для Улыбки: коронка циркониевая 36, цвет А3,5, к пятнице')).toEqual({ client: '3', work: 'Коронка циркониевая', teeth: '36', shade: 'A3.5', due: '2026-11-13' })
  // «15 ноября» — срок, а не пятнадцатый зуб; кириллица в цвете — тот же A2
  expect(draft('добавь заказ Белый клык виниры 11 21 а2 к 15 ноября')).toEqual({ client: '4', work: 'Винир E.max', teeth: '11, 21', shade: 'A2', due: '2026-11-15' })
  expect(draft('запиши капу для Образцовой через 3 дня')).toEqual({ client: '6', work: 'Капа', due: '2026-11-14' })
  expect(answer('новый заказ', world()).go).toBe('#/orders/new')
})

test('Дни: сегодняшний день недели — сегодня, прошедший месяц — следующий год, 31 февраля не бывает', () => {
  const day = (s: string) => askedDay(` ${s} `, today).day
  expect(['в среду', 'к понедельнику', 'послезавтра', 'к 5 января', 'к 31 февраля', 'жумага'].map(day)).toEqual([today, '2026-11-16', '2026-11-13', '2027-01-05', undefined, '2026-11-13'])
})

test('Кыргызча', () => {
  const ky = { lang: 'ky' as const }
  expect(say('Бүгүн эмне тапшыруу керек?', ky)).toBe('Тапшыруу (бүгүн): 1. Мөөнөтү өткөнү: 1.')
  expect(say('Бизге ким карыз?', ky)).toContain('Сизге карыз: 15 000 сом')
  expect(say('Кайсынын мөөнөтү өттү?', ky)).toBe('Мөөнөтү өткөнү: 1.')
  expect(say('Кайсы техник бош?', ky)).toBe('Азыр иши жок: Нурия Пробная.')
  expect(answer('Заказ жаз: коронка 36, түсү A2, эртеңге', world(ky)).go).toContain('due=2026-11-12')
})

test('Не понял — примеры, а не выдумка', () => {
  expect(answer('какая сегодня погода в Оше', world())).toMatchObject({ unknown: true })
  expect(answer('расскажи анекдот', world())).toMatchObject({ unknown: true })
  expect(answer('  ', world()).unknown).toBe(true)
})

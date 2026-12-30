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

test('Сводка, переделки, примерка, не раздали и вид работы', () => {
  expect(say('как дела')).toBe('В работе: 5. Сдать сегодня: 1. Просрочено: 1. Новые наряды: 1. Готово, но не отдано: 1.')
  expect(say('есть переделки?')).toBe('Переделок нет.')
  expect(say('что готово к примерке')).toBe('К примерке ничего не готово.')
  expect(say('что не раздали техникам')).toMatch(/^Ещё не раздали техникам: \d\.$/)
  expect(say('какие мосты в работе')).toBe('Мост. Сейчас в работе ничего нет.')
})

test('«В работе» — не название клиники, даже если клиника зовётся похоже', () => {
  const works = world().works.map((w, i) => (i ? w : { ...w, clinic: 'Клиника «Работников»' }))
  expect(say('какие мосты в работе', { works })).toBe('Мост. Сейчас в работе ничего нет.')
})

test('Цена — из своего прайса; цены нет — так и говорим; суммы скрыты — тоже', () => {
  const priced = { own: { ...own, prices: [{ ...own.prices[0]!, priceSom: 5500 }, { ...own.prices[1]!, priceSom: 9000 }, own.prices[2]!] } }
  expect(say('сколько стоит циркониевая коронка', priced)).toBe('Коронка циркониевая — 9 000 сом.')
  expect(say('почём коронки', priced)).toBe('Коронка металлокерамическая — 5 500 сом; Коронка циркониевая — 9 000 сом.')
  expect(say('цена винира', priced)).toBe('Винир E.max — цена не указана.')
  expect(say('сколько стоит мост', priced)).toBe('Такой работы в прайсе нет.')
  expect(say('сколько стоит коронка', { ...priced, money: false })).toBe(say('кто должен', { money: false }))
})

test('Помнит, о чём спросили: «а у Белого клыка?», «а просрочено?»', () => {
  const chain = (...qs: string[]) => qs.reduce<ReturnType<typeof answer> | undefined>((last, q) => answer(q, world(), last), undefined)!.say.replace(/[\u00a0\u202f]/g, ' ')
  expect(chain('кто нам должен', 'а Улыбка?')).toBe('Улыбка — долг 5 000 сом.')
  expect(chain('сколько должна Улыбка', 'а Белый клык?')).toBe('Стоматология «Белый клык» — долг 10 000 сом.')
  expect(chain('что делаем для Белого клыка', 'а просрочено?')).toBe('Стоматология «Белый клык». Просроченных работ нет.')
  expect(chain('что сдаём завтра', 'а для Арчи?')).toBe('Клиника Арча. Сдать завтра: 1.')
  // Сказано полностью — прошлый вопрос не мешает
  expect(chain('сколько должна Улыбка', 'что просрочено')).toBe('Просрочено: 1.')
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

const stock = [
  { id: 1, name: 'Винт M1.6', unit: 'шт', qty: 3, minQty: 4 }, { id: 2, name: 'Диск циркониевый A2', unit: 'шт', qty: 6, minQty: 2 },
  { id: 3, name: 'Диск циркониевый A3', unit: 'шт', qty: 0, minQty: 2 }, { id: 4, name: 'Воск базисный', unit: 'кг', qty: 2 }, { id: 5, name: 'Абатмент прямой', unit: 'шт', qty: 4 },
]
test.each([
  ['что заканчивается', 'Пора заказать: Винт M1.6 — 3 шт, Диск циркониевый A3 — 0 шт.'],
  ['сколько осталось циркония', 'На складе: Диск циркониевый A2 — 6 шт, Диск циркониевый A3 — 0 шт.'],
  ['сколько дисков а2 осталось', 'На складе: Диск циркониевый A2 — 6 шт.'],
  ['есть ли воск', 'На складе: Воск базисный — 2 кг.'],
  ['сколько абатментов на складе', 'На складе: Абатмент прямой — 4 шт.'],
  ['сколько виниров осталось сделать', 'Винир. Сейчас в работе ничего нет.'],
])('Склад: %s', (q, expected) => expect(say(q, { stock })).toBe(expected))

test.each([
  ['пришло 10 винтов', '#/stock?item=1&kind=IN&qty=10'],
  ['взяли 2 диска a3', '#/stock?item=3&kind=OUT&qty=2'],
  ['запиши на склад 5 абатментов', '#/stock?item=5&kind=IN&qty=5'],
  ['добавь на склад перчатки', '#/stock'],
  ['запиши коронку циркониевую 36', '#/orders/new?work=%D0%9A%D0%BE%D1%80%D0%BE%D0%BD%D0%BA%D0%B0+%D1%86%D0%B8%D1%80%D0%BA%D0%BE%D0%BD%D0%B8%D0%B5%D0%B2%D0%B0%D1%8F&teeth=36'],
])('В склад — только заполнить, сохраняет человек: %s', (q, go) => expect(answer(q, world({ stock })).go).toBe(go))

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

describe('Дела, а не только ответы', () => {
  const step = (q: string) => { const s = answer(q, world()).step; return s && [s.work.number, s.to] }
  test.each([
    ['заказ 5 готов', [5, 'DONE']], ['отдали заказ 7', [7, 'SHIPPED']], ['отдали 7', [7, 'SHIPPED']], ['прими заказ 24', [24, 'ACCEPTED']], ['заказ 5 на примерку', [5, 'FITTING_READY']],
    // Просто спросили — предлагаем следующий шаг
    ['где заказ 5', [5, 'DONE']], ['заказ 24', [24, 'ACCEPTED']],
    // Номер зуба — не номер заказа; такого заказа нет — и отмечать нечего
    ['коронка 5 готова', undefined], ['отдали 36', undefined],
  ])('%s', (q, expected) => expect(step(q)).toEqual(expected))

  test.each([
    ['Улыбка заплатила 5000', '#/clinics/own/3?pay=5000'], ['получили от Белого клыка 12 тысяч', '#/clinics/own/4?pay=12000'], ['запиши оплату Улыбка 2 500', '#/clinics/own/3?pay=2500'],
    ['Улыбка внесла 1,5 тысячи', '#/clinics/own/3?pay=1500'],
  ])('%s — оплата вписана, сохраняет человек', (q, go) => expect(answer(q, world()).go).toBe(go))

  test('Вопрос об оплате — не оплата; суммы скрыты — так и говорим', () => {
    expect(answer('Улыбка не заплатила 5000?', world()).go).toBeUndefined()
    expect(answer('кто заплатил', world()).go).toBeUndefined()
    expect(answer('Улыбка заплатила 5000', world({ money: false })).go).toBeUndefined()
  })

  test('«Кто должен» и «напомни Улыбке» — рядом готовое сообщение клинике', () => {
    expect(answer('кто нам должен', world()).debtors?.map((c) => c.id)).toEqual([4, 3])
    expect(answer('напомни Улыбке про долг', world()).debtors?.map((c) => c.id)).toEqual([3])
  })
})

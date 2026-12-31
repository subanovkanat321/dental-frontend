import { labStats, labTask } from '../../test/lab'
import { aboutMe, answerTech } from './labAskTech'
import type { MyTasks } from './labData'
import type { AskAnswer } from './labAsk'
import { labTips } from './labTips'

// Среда, 11 ноября
const today = '2026-11-11'
const mine = (over: Partial<MyTasks> = {}): MyTasks => ({
  name: 'Азамат', labs: ['Проба-Лаб'], earnedSom: 5600, advanceSom: 1000, payouts: [], stats: labStats(4), salarySom: 0, shifts: [],
  tasks: [labTask({ id: 1, number: 12, dueOn: today }), labTask({ id: 2, number: 13, dueOn: '2026-11-09', status: 'IN_WORK' }), labTask({ id: 3, number: 14, dueOn: '2026-11-12' }),
    labTask({ id: 4, number: 14, waiting: true, waitsFor: 'Нурия', dueOn: '2026-11-20' }), labTask({ id: 5, number: 10, status: 'DONE' })],
  free: [labTask({ id: 9, number: 30, techId: undefined })], ...over,
})
const ask = (q: string, over?: Partial<MyTasks>, lang: 'ru' | 'ky' = 'ru') => {
  const a = answerTech(q, { lang, mine: mine(over), today })
  return [a.say.replace(/[\u00a0\u202f]/g, ' '), a.tasks?.map((t) => t.id)]
}

test.each([
  ['Что мне делать сегодня?', 'На сегодня: 2. Всего заданий: 4.', [2, 1]],
  ['что срочного', 'На сегодня: 2. Всего заданий: 4.', [2, 1]],
  ['что сдать завтра', 'Сдать завтра: 1.', [3]],
  ['Что просрочено?', 'Просрочено: 1.', [2]],
  ['Есть свободная работа?', 'Можно взять: 1.', [9]],
  ['что я жду', 'Ждут другого техника: 1. № 14 — Нурия.', [4]],
  ['где заказ 14', 'Заказ № 14 — ваших работ: 2.', [3, 4]],
  ['заказ 99', 'По заказу № 99 у вас заданий нет.', []],
  ['какой цвет у заказа 12', 'Заказ № 12, Клиника-А: Коронка 36. Срок — 11 ноября.', [1]],
  ['сколько за заказ 12', 'Заказ № 12, Клиника-А: Коронка 36. За работу — 1 200 сом. Срок — 11 ноября.', [1]],
  ['что за заказ 30', 'Заказ № 30 можно взять. Скажите: «Возьму 30».', [9]],
  ['дай работу', 'Можно взять: 1.', [9]],
  ['что на этой неделе', 'На неделю: 3.', [2, 1, 3]],
  ['сколько я сделал в этом месяце', 'За этот месяц сдано: 4, начислено 5 600 сом.', undefined],
  ['сколько мне заплатят', 'К выплате 4 600 сом. Сдано за этот месяц — 5 600 сом.', undefined],
  ['когда у меня смена', 'Скажите «Я пришёл» или «Я ушёл» — отмечу. Кнопка смены — вверху «Моих заданий».', undefined],
  ['спасибо', 'Пожалуйста!', undefined],
  ['Сколько я заработал?', 'К выплате 4 600 сом. Сдано за этот месяц — 5 600 сом.', undefined],
])('%s', (q, say, ids) => expect(ask(q)).toEqual([say, ids]))

test('Заданий нет — предлагает свободные; не понял — так и говорит', () => {
  expect(ask('что делать', { tasks: [] })).toEqual(['Заданий сейчас нет. Можно взять: 1.', [9]])
  expect(answerTech('почему трава зелёная', { lang: 'ru', mine: mine(), today }).unknown).toBe(true)
})

test('По-кыргызски: что делать и сколько заработал', () => {
  expect(ask('Бүгүн эмне кылам?', undefined, 'ky')).toEqual(['Бүгүнкү: 2. Бардык тапшырма: 4.', [2, 1]])
  expect(ask('Канча иштеп таптым?', undefined, 'ky')[0]).toMatch(/^Төлөнө турганы: 4 600 сом/)
})

test('Хозяин лаборатории, который и сам работает: о себе — «мои задания», о лаборатории — обычный вопрос', () => {
  expect(aboutMe('какие мои задания')).toBe(true)
  expect(aboutMe('сколько я заработал')).toBe(true)
  expect(aboutMe('что сдать сегодня')).toBe(false)
  expect(aboutMe('кто мне должен')).toBe(false)
})

test('Советы технику — про его задания и заработок; прайса, долгов и склада лаборатории среди них нет', () => {
  const none = { setup: false, money: false } as Parameters<typeof labTips>[1]
  expect(labTips('ru', none, false).map((x) => x.href)).toEqual(['', '#/mine', '#/earned', '#/community', '#/settings'])
  expect(labTips('ky', none, false)[0]!.text).toContain('бүгүн эмне кылам')
  expect(labTips('ru', none, true).some((x) => x.id === 'free')).toBe(false)
})

test('Условия, а не накопленное: «какая у меня ставка», «какой у меня оклад»', () => {
  expect(ask('какая у меня ставка')[0]).toBe('За работу — сумма в каждом задании.')
  expect(ask('какой у меня оклад', { salarySom: 30000 })[0]).toBe('Оклад — 30 000 сом в месяц. За работу — сумма в каждом задании.')
  expect(aboutMe('какая у меня ставка')).toBe(true)
})

test('Инструменты у техника: «открой инструменты» и «сколько воды на гипс» — в раздел, а не «не понял»', () => {
  for (const q of ['какие есть калькуляторы', 'сколько воды на 150 г гипса', 'программа печи']) expect(answerTech(q, { lang: 'ru', mine: mine(), today }).link?.href).toBe('#/tools')
  expect(answerTech('открой инструменты', { lang: 'ru', mine: mine(), today }).go).toBe('#/tools')
})

describe('Дела техника: спросил и отметил', () => {
  const shift = (over: object = {}) => ({ techId: 7, lab: 'Проба-Лаб', ...over }) as MyTasks['shifts'][number]
  function talk(lines: string[], over?: Partial<MyTasks>, lang: 'ru' | 'ky' = 'ru'): AskAnswer {
    let last: AskAnswer | undefined
    for (const line of lines) last = answerTech(line, { lang, mine: mine(over), today }, last)
    return last!
  }
  test.each<[string[], string, object | undefined]>([
    [['возьму 30'], '№ 30, Каркас: Коронка 36. Взять себе?', { kind: 'mine', act: 'TAKE', taskId: 9 }],
    [['беру заказ 30'], '№ 30, Каркас: Коронка 36. Взять себе?', { act: 'TAKE' }],
    [['заказ 12 готов'], '№ 12, Каркас: Коронка 36. Отметить «Готово»?', { act: 'DONE', taskId: 1 }],
    [['готово'], '№ 13, Каркас: Коронка 36. Отметить «Готово»?', { act: 'DONE', taskId: 2 }],
    [['начинаю 12'], '№ 12, Каркас: Коронка 36. Начать?', { act: 'START', taskId: 1 }],
    [['доделал коронку', '13'], '№ 13, Каркас: Коронка 36. Отметить «Готово»?', { taskId: 2 }],
  ])('%j', (lines, say, deal) => {
    const a = talk(lines)
    expect(a.say).toBe(say)
    expect(a.deal).toMatchObject(deal!)
    expect(talk([...lines, 'да']).run).toBe(true)
    expect(talk([...lines, 'нет'])).toEqual({ say: 'Хорошо, не записываю.' })
  })
  test('Ждёт другого техника — отметить нельзя; у того же заказа есть работа в руках — речь о ней', () => {
    expect(talk(['заказ 14 готов'], { tasks: [labTask({ id: 4, number: 14, waiting: true, waitsFor: 'Нурия' })] })).toMatchObject({ say: '№ 14, Каркас: Коронка 36: сначала закончит другой техник.' })
    expect(talk(['заказ 14 готов'])).toMatchObject({ deal: { act: 'DONE', taskId: 3 } })
  })
  test('Сразу несколько: «12 и 13 готовы»', () => expect(talk(['12 и 13 готовы'])).toMatchObject({ say: '№ 12, Каркас: Коронка 36; № 13, Каркас: Коронка 36. Отметить «Готово»?', deal: { act: 'DONE', all: [1, 2] } }))
  test('Вернуть работу в свободные можно, а данную руководителем — нет; рано отметил — обратно в работу', () => {
    const tasks = [labTask({ id: 1, number: 15, step: 2 }), labTask({ id: 2, number: 16, step: undefined, proposed: false }), labTask({ id: 3, number: 10, status: 'DONE' }), labTask({ id: 4, number: 9, status: 'DONE', paidAt: '2026-11-03T05:00:00Z' })]
    expect(talk(['верни 15'], { tasks })).toMatchObject({ say: '№ 15, Каркас: Коронка 36. Вернуть в свободные? Её возьмёт другой.', deal: { act: 'BACK', taskId: 1 } })
    expect(talk(['верни 16'], { tasks }).deal).toBeUndefined()
    expect(talk(['10 ещё не готов'], { tasks })).toMatchObject({ deal: { act: 'REDO', taskId: 3 } })
    expect(talk(['верни 9 в работу'], { tasks }).deal).toBeUndefined()
  })
  test('После списка: «второй», «возьму первый», «31» — о показанном', () => {
    const free = [labTask({ id: 9, number: 30, techId: undefined }), labTask({ id: 10, number: 31, techId: undefined })]
    for (const [q, id] of [['второй', 10], ['возьму первый', 9], ['31', 10], ['последнюю', 10]] as const) expect(talk(['что можно взять', q], { free })).toMatchObject({ deal: { act: 'TAKE', taskId: id } })
    expect(talk(['беру новую работу'], { free }).choices).toHaveLength(2)
  })
  test('«А в октябре?» — тот же вопрос за другой месяц; «повтори» — тот же ответ', () => {
    expect(talk(['сколько я заработал', 'а в октябре']).say).toBe('Октябрь: сдано — 0, начислено 0 сом.')
    expect(talk(['сколько я заработал', 'повтори']).say).toMatch(/^К выплате/)
    expect(talk(['хватит']).close).toBe(true)
  })
  test('Смена: пришёл, уже здесь, ушёл; две лаборатории — в какой', () => {
    expect(talk(['я пришёл'], { shifts: [shift()] })).toMatchObject({ deal: { kind: 'shift', came: true, techId: 7 }, ok: expect.anything() })
    expect(talk(['я пришла'], { shifts: [shift({ cameAt: '2026-11-11T03:00:00Z' })] }).deal).toBeUndefined()
    expect(talk(['я ушёл'], { shifts: [shift({ cameAt: '2026-11-11T03:00:00Z' })] })).toMatchObject({ deal: { came: false } })
    expect(talk(['ухожу'], { shifts: [shift()] }).deal).toBeUndefined()
    expect(talk(['я на работе'], { shifts: [shift(), shift({ techId: 8, lab: 'Вторая' })] }).choices?.map((c) => c.label)).toEqual(['Проба-Лаб', 'Вторая'])
    expect(talk(['я пришёл']).deal).toBeUndefined()
  })
  test('По-кыргызски — то же', () => {
    expect(talk(['30-заказды алам'], undefined, 'ky')).toMatchObject({ deal: { act: 'TAKE', taskId: 9 } })
    expect(talk(['12-заказ даяр', 'ооба'], undefined, 'ky')).toMatchObject({ run: true, deal: { act: 'DONE', taskId: 1 } })
    expect(talk(['келдим'], { shifts: [shift()] }, 'ky')).toMatchObject({ deal: { came: true } })
  })
  test('Вопрос — не дело', () => { for (const q of ['что готово', 'какие готовы', 'есть что взять', 'сколько я сделал в этом месяце']) expect(talk([q]).deal).toBeUndefined() })
})

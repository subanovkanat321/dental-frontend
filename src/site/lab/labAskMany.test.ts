import { askWorld, plainSay, techTalk } from '../../test/labAsk'
import { answer, type AskAnswer, type AskWorld } from './labAsk'
import type { Deal } from './labAskDeal'

/**
 * Десятки тысяч фраз: глаголы × порядок слов × имена и падежи × суммы и дни цифрами и словами. Проверяем не текст ответа, а само дело:
 * тот ли заказ, та ли сумма, тот ли день. Весь перебор занимает пару секунд. Показать больше промахов — ASK_SHOW=50.
 */
const SHOW = Number(process.env.ASK_SHOW ?? 12)
type Case = [phrase: string, want: { kind: Deal['kind'] | 'none' } & Record<string, unknown>]
const cross = <T extends readonly (readonly unknown[])[]>(...lists: T): { [K in keyof T]: T[K][number] }[] =>
  lists.reduce<unknown[][]>((all, list) => all.flatMap((x) => list.map((y) => [...x, y])), [[]]) as never
const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim()

/** «Заказ 5 готов» — не дело, а кнопка шага (step): приводим к одному виду. На вопрос такая кнопка — только подсказка. */
const heardOf = (a: AskAnswer, want: string): Record<string, unknown> => a.deal ?? (a.step && want !== 'none' ? { kind: 'stage', keys: [a.step.work.key], to: a.step.to } : { kind: 'none' })
const same = (want: unknown, got: unknown): boolean => Array.isArray(want) ? JSON.stringify(want) === JSON.stringify(got) : want === got
function check(name: string, cases: Case[], over: Partial<AskWorld> = {}) {
  test(`${name}: ${cases.length}`, () => {
    const world = askWorld(over)
    const bad: string[] = []
    for (const [phrase, want] of cases) {
      const a = answer(phrase, world)
      const got = heardOf(a, want.kind)
      const off = Object.entries(want).filter(([k, v]) => !same(v, got[k]))
      if (off.length) bad.push(`${phrase} → ждали ${JSON.stringify(Object.fromEntries(off))}, услышал ${JSON.stringify(got)} «${plainSay(a.say).slice(0, 90)}»`)
    }
    expect(bad.length ? [`не поняли ${bad.length} из ${cases.length}`, ...bad.slice(0, SHOW)] : []).toEqual([])
  })
}

/* ---------- По-русски ---------- */

const SUMS = [['3000', 3000], ['3 000 сом', 3000], ['три тысячи', 3000], ['3 тысячи сомов', 3000], ['2500', 2500], ['две с половиной тысячи', 2500], ['1 200 сом', 1200], ['тысячу двести', 1200]] as const
const PAST = [['', undefined], ['вчера', '2026-11-10'], ['сегодня', '2026-11-11'], ['10 ноября', '2026-11-10']] as const
const THINGS = [['на гипс', 'MATERIALS'], ['на такси', 'DELIVERY'], ['за аренду', 'RENT'], ['на фрезы', 'MATERIALS'], ['за свет', 'OTHER'], ['на налоги', 'TAX'], ['на новую печь', 'EQUIPMENT']] as const
check('Расход', [
  ...cross(['запиши расход', 'потратили', 'ушло', 'запиши потратили', 'надо записать расход', 'Альтрон, запиши пожалуйста расход'], SUMS, THINGS, PAST).flatMap(([verb, [s, som], [thing, category], [day, on]]): Case[] => [
    [squeeze(`${verb} ${s} ${thing} ${day}`), { kind: 'expense', som, category, ...(on && on !== '2026-11-11' ? { day: on } : {}) }], [squeeze(`${day} ${verb} ${thing} ${s}`), { kind: 'expense', som, category }]]),
])

const CLINICS = [[['Улыбка', 'Улыбки', 'Улыбке'], 3], [['Белый клык', 'Белого клыка', 'Белому клыку'], 4]] as const
check('Оплата клиники', cross(CLINICS, SUMS).flatMap(([[[who, whose, whom], clientId], [s, som]]): Case[] => [
  `${who} заплатила ${s}`, `${who} оплатила ${s}`, `${who} перевела ${s}`, `${who} внесла ${s}`, `получили от ${whose} ${s}`, `пришла оплата от ${whose} ${s}`, `запиши оплату ${whose} ${s}`, `запиши что ${who} заплатила ${s}`,
  `${who} рассчиталась ${s}`, `${s} заплатила ${who}`, `от ${whose} получили ${s}`, `прими оплату от ${whose} ${s}`, `запиши ${whom} оплату ${s}`, `${who} скинула ${s}`, `вчера ${who} заплатила ${s}`,
].map((q) => [q, { kind: 'pay', clientId, som }])))

const TECHS = [[['Азамат', 'Азамату', 'Азамата'], 1], [['Нурия', 'Нурие', 'Нурию'], 2]] as const
check('Выплата', cross(TECHS, SUMS).flatMap(([[[, to], techId], [s, som]]): Case[] => [
  ...[`дай ${to} аванс ${s}`, `аванс ${to} ${s}`, `запиши аванс ${to} ${s}`, `выдали ${to} аванс ${s}`, `${to} аванс ${s}`, `${to} дали аванс ${s}`].map((q): Case => [q, { kind: 'payout', techId, what: 'ADVANCE', som }]),
  ...[`премия ${to} ${s}`, `дай ${to} премию ${s}`, `запиши премию ${s} ${to}`, `${to} премия ${s}`].map((q): Case => [q, { kind: 'payout', techId, what: 'BONUS', som }]),
]))

/** Как называют заказ № 5 (свой), № 21 (наряд Tish) и № 6. */
const ORDERS = [[['заказ 5', 'пятый заказ', 'заказ номер 5', '№ 5', '5 заказ', 'заказ пять'], 'own-10'], [['заказ 21', 'двадцать первый заказ', 'наряд 21', '№ 21', '21 заказ'], 'tish-5-21'], [['заказ 6', 'шестой заказ', 'заказ № 6'], 'own-11']] as const
const NAMES = ORDERS.flatMap(([names, key]) => names.map((n) => [n, key] as const))
const DAYS = [['на завтра', '2026-11-12'], ['на послезавтра', '2026-11-13'], ['на понедельник', '2026-11-16'], ['на 20 ноября', '2026-11-20'], ['на двадцатое ноября', '2026-11-20'], ['на 20.11', '2026-11-20'], ['на двадцатое', '2026-11-20'], ['на следующую среду', '2026-11-18'],
  ['на конец месяца', '2026-11-30'], ['через неделю', '2026-11-18'], ['через 4 дня', '2026-11-15'], ['на 5 декабря', '2026-12-05']] as const
check('Срок', cross(NAMES, DAYS).flatMap(([[name, key], [day, on]]): Case[] => {
  if (key === 'tish-5-21' && on === '2026-11-12' || key === 'own-10' && on === '2026-11-13') return []
  return [`перенеси ${name} ${day}`, `${name} перенеси ${day}`, `сдвинь ${name} ${day}`, `отложи ${name} ${day}`, `${day} перенеси ${name}`, `поставь срок ${name} ${day}`, `можешь перенести ${name} ${day}`, `перенеси пожалуйста ${name} ${day}`, `давай ${name} перенесём ${day}`]
    .map((q) => [q, { kind: 'due', keys: [key], day: on }])
}))
const HOURS = [['к 15:00', '15:00'], ['к 3 часам', '15:00'], ['в 10 утра', '10:00'], ['к 17.30', '17:30']] as const
check('Срок с часом', cross(NAMES.filter(([, key]) => key.startsWith('own')), DAYS.slice(0, 6), HOURS).flatMap(([[name, key], [day, on], [hour, at]]): Case[] =>
  [`перенеси ${name} ${day} ${hour}`, `${name} ${day} ${hour}`, `поставь ${name} ${day} ${hour}`].map((q) => [q, { kind: 'due', keys: [key], day: on, at }])))

check('Отдать технику', cross(NAMES, TECHS, [['', undefined], ['к пятнице', '2026-11-13'], ['к 20 ноября', '2026-11-20'], ['срочно', undefined]] as const).flatMap(([[name, key], [[who, to], techId], [day, on]]): Case[] =>
  [`отдай ${name} ${to} ${day}`, `${name} отдай ${to} ${day}`, `поручи ${to} ${name} ${day}`, `передай ${name} ${to} ${day}`, `${to} ${name} ${day}`, `пусть ${name} делает ${who} ${day}`, `назначь ${to} ${name} ${day}`, `${name} — ${to} ${day}`]
    .map((q) => [squeeze(q), { kind: 'task', keys: [key], techId, ...(on ? { day: on } : {}), ...(day === 'срочно' ? { urgent: true } : {}) }])))

check('Состояние', [
  ...cross(NAMES, ['готов', 'сделали', 'сделан', 'доделали', 'закончили', 'отметь готовым', 'уже готов']).flatMap(([[name, key], done]): Case[] => [[`${name} ${done}`, { kind: 'stage', keys: [key], to: 'DONE' }]]),
  ...cross([['заказ 7', 'own-12'], ['седьмой заказ', 'own-12'], ['№ 12', 'own-13'], ['заказ 12', 'own-13'], ['двенадцатый', 'own-13']] as const, ['отдали', 'отвезли', 'отправили', 'забрали', 'доставили']).flatMap(([[name, key], sent]): Case[] => [`${sent} ${name}`, `${name} ${sent}`].map((q) => [q, { kind: 'stage', keys: [key], to: 'SHIPPED' }])),
  ...['5 и 21 готовы', '5, 21 готовы', 'заказы 5 и 21 готовы', 'пятый и двадцать первый готовы', 'готовы 5 и 21', 'отметь 5 и 21 готовыми'].map((q): Case => [q, { kind: 'stage', keys: ['own-10', 'tish-5-21'], to: 'DONE' }]),
])

const WORKS = [['коронка циркониевая', 'Коронка циркониевая'], ['циркониевую коронку', 'Коронка циркониевая'], ['металлокерамическую коронку', 'Коронка металлокерамическая'], ['винир', 'Винир E.max'], ['винир емакс', 'Винир E.max']] as const
const TEETH = [['36', '36'], ['на 36', '36'], ['11 21', '11, 21'], ['на тридцать шестой зуб', '36'], ['35-37', '35, 36, 37'], ['зубы 11 и 21', '11, 21']] as const
const DUE = [['к пятнице', '2026-11-13'], ['на 20 ноября', '2026-11-20'], ['через 5 дней', '2026-11-16'], ['к двадцатому', '2026-11-20']] as const
describe('Новый заказ', () => {
  const cases = cross(CLINICS, WORKS, TEETH, [['A2', 'A2'], ['цвет а3,5', 'A3.5'], ['', undefined]] as const, DUE).flatMap(([[[who, whose, whom], clientId], [work, name], [teeth, tooth], [shade, hue], [day, on]]) =>
    [`запиши заказ ${whom}: ${work} ${teeth} ${shade} ${day}`, `новый заказ от ${whose} ${work} ${teeth} ${shade} ${day}`, `${who} прислала ${work} ${teeth} ${shade} ${day}`, `${work} ${teeth} ${shade} ${whom} ${day}`].map((q) => [squeeze(q), clientId, name, tooth, hue, on] as const))
  test(`Клиника, работа, зубы, цвет и срок из одной фразы: ${cases.length}`, () => {
    const world = askWorld()
    const bad = cases.flatMap(([q, clientId, name, teeth, shade, day]) => {
      const a = answer(q, world)
      const d = a.deal?.kind === 'order' ? a.deal : undefined
      const w = d?.works?.[0]
      return d && d.clientId === clientId && d.day === day && d.works?.length === 1 && w?.work === name && w.teeth === teeth && (w.shade || undefined) === shade ? [] : [`${q} → ${JSON.stringify(a.deal)} «${plainSay(a.say).slice(0, 80)}»`]
    })
    expect(bad.length ? [`не поняли ${bad.length} из ${cases.length}`, ...bad.slice(0, SHOW)] : []).toEqual([])
  })
})

const QTY = [['10', 10], ['десять', 10], ['5', 5], ['две', 2]] as const
const ITEMS = [[['винтов', 'винты', 'винта'], 1], [['дисков', 'диски', 'диска'], 2]] as const
check('Склад', cross(ITEMS, QTY).flatMap(([[[many], itemId], [n, qty]]): Case[] => [
  ...[`пришло ${n} ${many}`, `привезли ${n} ${many}`, `купили ${n} ${many}`, `запиши на склад ${n} ${many}`, `поступило ${many} ${n}`, `на склад пришло ${n} ${many}`].map((q): Case => [q, { kind: 'stock', itemId, move: 'IN', qty }]),
  ...(itemId === 2 && qty > 3 ? [] : [`взяли ${n} ${many}`, `потратили ${n} ${many}`, `спиши ${n} ${many}`, `ушло ${n} ${many}`, `израсходовали ${n} ${many}`]).map((q): Case => [q, { kind: 'stock', itemId, move: 'OUT', qty }]),
  ...[`${many} осталось ${n}`, `осталось ${n} ${many}`].map((q): Case => [q, { kind: 'stock', itemId, move: 'COUNT', qty }]),
]))

check('Цена', cross([['циркониевую коронку', 2], ['коронку циркониевую', 2], ['винир', 3], ['металлокерамику', 1]] as const, [['9500', 9500], ['девять пятьсот', 9500], ['10 000 сом', 10000], ['десять тысяч', 10000]] as const).flatMap(([[work, priceId], [s, som]]): Case[] =>
  [`поставь цену на ${work} ${s}`, `измени цену на ${work} на ${s}`, `цена на ${work} теперь ${s}`, `подними цену на ${work} до ${s}`, `поменяй цену ${work} ${s}`].map((q) => [q, { kind: 'price', id: priceId, som }])))

const DONE = [['заказ 7', 'own-12'], ['седьмой заказ', 'own-12'], ['№ 12', 'own-13'], ['заказ 12', 'own-13']] as const
check('Переделка', cross(DONE, [['к пятнице', '2026-11-13'], ['на 20 ноября', '2026-11-20'], ['', undefined]] as const).flatMap(([[name, key], [day, on]]): Case[] =>
  [`${name} на переделку ${day}`, `переделать ${name} ${day}`, `${name} вернули на переделку ${day}`, `верни ${name} на переделку ${day}`, `оформи переделку ${name} ${day}`]
    .map((q) => [squeeze(q), { kind: 'rework', keys: [key], ...(on ? { day: on } : {}) }])))
check('Сообщение клинике', cross([['по заказу 21', 'tish-5-21'], ['по наряду 21', 'tish-5-21']] as const, ['какой цвет', 'когда примерка', 'пришлите скан', 'нужен слепок']).flatMap(([[name, key], text]): Case[] =>
  [`напиши клинике ${name}: ${text}`, `спроси у клиники ${name}: ${text}`, `напиши ${name}: ${text}`].map((q) => [q, { kind: 'message', keys: [key] }])))
check('Новая клиника и новый человек', [
  ...cross(['Добавь клинику', 'Новая клиника', 'Запиши новую клинику', 'Добавь новую клинику'], ['Дентал Плюс', 'Мой зубной', 'Айсберг']).map(([verb, name]): Case => [`${verb} ${name}`, { kind: 'client', name }]),
  ...cross(['Добавь техника', 'Новый техник', 'Запиши нового техника'], ['Бакыт', 'Айгуль Пробная']).map(([verb, name]): Case => [`${verb} ${name}`, { kind: 'person', name, role: 'TECHNICIAN' }]),
  ...cross(['Добавь курьера', 'Новый курьер'], ['Эрлан', 'Мира']).map(([verb, name]): Case => [`${verb} ${name}`, { kind: 'person', name, role: 'COURIER' }]),
])
check('Склад с ценой', cross(ITEMS, QTY, [['за 3000', 3000], ['за три тысячи сом', 3000], ['на 1 500 сом', 1500]] as const).flatMap(([[[many], itemId], [n, qty], [price, som]]): Case[] =>
  [`пришло ${n} ${many} ${price}`, `купили ${n} ${many} ${price}`, `привезли ${n} ${many} ${price}`].map((q) => [q, { kind: 'stock', itemId, move: 'IN', qty, som }])))
check('Письмо в поддержку', cross(['напиши в поддержку', 'сообщи в поддержку', 'напиши в Tish'], ['не приходят уведомления', 'не открывается отчёт', 'как поменять название лаборатории']).map(([verb, text]): Case => [`${verb}: ${text}`, { kind: 'support' }]))

/** Спросили — отвечаем, ничего не записывая. */
check('Вопрос — не дело', [
  ...cross(NAMES, ['где', 'когда будет готов', 'кто делает', 'сколько стоит', 'какой цвет у', 'что с', 'какой срок у', 'кому отдали', 'оплачен ли']).map(([[name], ask]): Case => [`${ask} ${name}?`, { kind: 'none' }]),
  ...cross(CLINICS, ['сколько должна', 'когда заплатила', 'что делаем для', 'какой телефон у', 'какие заказы у', 'когда последний раз заказывала']).map(([[[who, whose]], ask]): Case => [`${ask} ${/ (?:для|у)$/.test(ask) ? whose : who}?`, { kind: 'none' }]),
  ...cross(TECHS, ['сколько работы у', 'сколько заработал', 'что делает', 'сколько мы должны', 'на работе ли', 'сколько сдал']).map(([[[who, to, whom]], ask]): Case => [`${ask} ${ask.endsWith(' у') ? whom : ask.endsWith('должны') ? to : who}?`, { kind: 'none' }]),
  ...cross(['сколько', 'на что', 'куда'], ['потратили', 'ушло', 'заплатили'], ['', 'сегодня', 'вчера', 'в октябре', 'за неделю', 'за 3 месяца', 'за год']).map((x): Case => [`${squeeze(x.join(' '))}?`, { kind: 'none' }]),
].filter(([q]) => !/где заказ|что с заказ|где №|что с №|где наряд|что с наряд|где \S+ заказ|что с \S+ заказ|где двадцать|что с двадцать/.test(q)))

/* ---------- Техник ---------- */

test('Техник: взять, начать, сдать — по номеру цифрами и словами', () => {
  const cases = [
    ...cross([['30', 9], ['заказ 30', 9], ['тридцатый', 9], ['31', 10], ['тридцать первый', 10]] as const, ['возьму', 'беру', 'возьми мне', 'забираю']).map(([[n, id], verb]) => [`${verb} ${n}`, 'TAKE', id] as const),
    ...cross([['12', 1], ['заказ 12', 1], ['двенадцатый', 1], ['15', 6], ['пятнадцатый заказ', 6]] as const, ['готов', 'сделал', 'закончил', 'доделал', 'сдал']).map(([[n, id], verb]) => [`${n} ${verb}`, 'DONE', id] as const),
    ...cross([['12', 1], ['заказ 12', 1], ['двенадцатый', 1]] as const, ['начинаю', 'начал', 'приступаю к', 'начну']).map(([[n, id], verb]) => [`${verb} ${n}`, 'START', id] as const),
  ]
  const bad = cases.filter(([q, act, taskId]) => { const d = techTalk([q]).deal; return !(d?.kind === 'mine' && d.act === act && d.taskId === taskId) }).map(([q]) => q)
  expect(bad).toEqual([])
})

/* ---------- Кыргызча ---------- */

const KY_SUMS = [['3000', 3000], ['3 000 сом', 3000], ['үч миң', 3000], ['3 миң сом', 3000], ['беш миң', 5000]] as const
check('Чыгым', cross(KY_SUMS, [['гипске', 'MATERIALS'], ['таксиге', 'DELIVERY'], ['ижарага', 'RENT'], ['салыкка', 'TAX']] as const, ['', 'кечээ'] as const).flatMap(([[s, som], [thing, category], day]): Case[] =>
  [`${day} ${thing} ${s} кетти`, `${day} ${thing} ${s} короттук`, `чыгым жаз ${s} ${thing} ${day}`, `${thing} ${s} чыгым жаз ${day}`].map((q) => [squeeze(q), { kind: 'expense', som, category, ...(day ? { day: '2026-11-10' } : {}) }])), { lang: 'ky' })
check('Төлөм', cross([['Улыбка', 'Улыбкадан', 3], ['Белый клык', 'Белый клыктан', 4]] as const, KY_SUMS).flatMap(([[who, from, clientId], [s, som]]): Case[] =>
  [`${who} ${s} төлөдү`, `${from} ${s} алдык`, `${who} ${s} берди`, `төлөм жаз ${who} ${s}`].map((q) => [q, { kind: 'pay', clientId, som }])), { lang: 'ky' })
const KY_ORDERS = [['5-заказды', 'own-10'], ['5 заказды', 'own-10'], ['бешинчи заказды', 'own-10'], ['21-заказды', 'tish-5-21'], ['6-заказды', 'own-11']] as const
const KY_DAYS = [['эртеңге', '2026-11-12'], ['дүйшөмбүгө', '2026-11-16'], ['20-ноябрга', '2026-11-20'], ['айдын аягына', '2026-11-30'], ['бир жумадан кийинге', undefined]] as const
check('Мөөнөт', cross(KY_ORDERS, KY_DAYS.filter(([, on]) => on)).flatMap(([[name, key], [day, on]]): Case[] =>
  key === 'tish-5-21' && on === '2026-11-12' ? [] : [`${name} ${day} жылдыр`, `${name} ${day} которуп кой`, `${name} ${day} кой`].map((q) => [q, { kind: 'due', keys: [key], day: on }])), { lang: 'ky' })
check('Техникке берүү', cross(KY_ORDERS, [['Азаматка', 1], ['Нурияга', 2]] as const).flatMap(([[name, key], [to, techId]]): Case[] =>
  [`${name} ${to} бер`, `${to} ${name} бер`, `${name} ${to} берип кой`].map((q) => [q, { kind: 'task', keys: [key], techId }])), { lang: 'ky' })
check('Баа', cross([['циркон коронканын', 2], ['винирдин', 3], ['металлокерамиканын', 1]] as const, [['9500', 9500], ['он миң', 10000], ['6 миң сом', 6000]] as const).flatMap(([[work, id], [s, som]]): Case[] =>
  [`${work} баасын ${s} кыл`, `${work} баасы ${s} болсун`, `${work} баасын ${s} кылып өзгөрт`].map((q) => [q, { kind: 'price', id, som }])), { lang: 'ky' })
check('Жаңы заказ', cross([['Улыбкадан', 'Улыбкага', 3], ['Белый клыктан', 'Белый клыкка', 4]] as const, [['циркон коронка', 'Коронка циркониевая'], ['винир', 'Винир E.max']] as const, KY_DAYS.slice(0, 3)).flatMap(([[from, to, clientId], [work], [day, on]]): Case[] =>
  [`${to} заказ жаз: ${work} 36 ${day}`, `${from} жаңы заказ ${work} 36 ${day}`, `жаңы заказ ${from}: ${work} 36 ${day}`].map((q) => [q, { kind: 'order', clientId, day: on }])), { lang: 'ky' })
check('Кампа', cross([['винт', 1], ['диск', 2]] as const, [['10', 10], ['беш', 5]] as const).flatMap(([[what, itemId], [n, qty]]): Case[] => [
  ...[`${n} ${what} келди`, `${n} ${what} сатып алдык`, `кампага ${n} ${what} келди`].map((q): Case => [q, { kind: 'stock', itemId, move: 'IN', qty }]),
  ...(itemId === 2 && qty > 3 ? [] : [`${n} ${what} алдык`, `${n} ${what} кетти`].map((q): Case => [q, { kind: 'stock', itemId, move: 'OUT', qty }])),
]), { lang: 'ky' })
check('Айлык жана аванс', cross([['Азаматка', 1], ['Нурияга', 2]] as const, KY_SUMS).flatMap(([[to, techId], [s, som]]): Case[] =>
  [`${to} ${s} аванс бер`, `${to} аванс ${s}`, `${to} аванс жаз ${s}`].map((q) => [q, { kind: 'payout', techId, what: 'ADVANCE', som }])), { lang: 'ky' })
check('Абалы', cross([['5-заказ', 'own-10'], ['бешинчи заказ', 'own-10'], ['21-заказ', 'tish-5-21']] as const, ['даяр', 'даяр болду', 'бүттү']).map(([[name, key], done]): Case => [`${name} ${done}`, { kind: 'stage', keys: [key], to: 'DONE' }]), { lang: 'ky' })
check('Суроо — иш эмес', cross(['5-заказ', '21-заказ', 'бешинчи заказ'], ['качан даяр болот', 'канча турат', 'ким жасап жатат', 'мөөнөтү качан', 'түсү кандай', 'кимге берилген']).map((x): Case => [`${x.join(' ')}?`, { kind: 'none' }]), { lang: 'ky' })

import { answer, type AskAnswer, type AskWorld } from '../site/lab/labAsk'
import { answerTech } from '../site/lab/labAskTech'
import { stageName } from '../site/lab/labAppTexts'
import { allWorks, type LabData, type MyTasks, type Tech } from '../site/lab/labData'
import { monthBefore } from '../site/lab/labReportTexts'
import type { StockItem } from '../site/lab/labStockTexts'
import { labClient, labOrder, labStats, labTask, tishClinic } from './lab'

/** Вымышленная лаборатория для проверок Альтрона: клиники, заказы, люди, склад, отчёт, касса и рецепты. Среда, 11 ноября. */
export const askToday = '2026-11-11'

type Price = LabData['own']['prices'][number]
export const askPrice = (id: number, name: string, priceSom?: number, over: object = {}) =>
  ({ id, name, priceSom, per: 'UNIT', since: '2026-01-01T00:00:00Z', stages: [], norms: [], ...over }) as unknown as Price
export const askTech = (id: number, name: string, over: Partial<Tech> = {}) => ({ id, name, open: 0, overdue: 0, dueSom: 0, role: 'TECHNICIAN', ...over }) as Tech
const item = (id: number, name: string, qty: number, unit = 'шт') => ({ id, name, qty, unit }) as StockItem

export const askOwn: LabData['own'] = {
  labName: 'Проба-Лаб', money: { dueSom: 15000, monthSom: 42000, months: [] } as unknown as LabData['own']['money'], payments: [], stockLow: 0,
  clients: [labClient({ dueSom: 5000 }), labClient({ id: 4, name: 'Стоматология «Белый клык»', dueSom: 10000 }), labClient({ id: 6, name: 'Доктор Образцова', dueSom: 0, inTish: true })],
  prices: [askPrice(1, 'Коронка металлокерамическая', 5500, { days: 5 }), askPrice(2, 'Коронка циркониевая', 9000, { days: 4 }), askPrice(3, 'Винир E.max', 12000), askPrice(4, 'Капа', 1500, { per: 'JAW' })],
  orders: [
    labOrder({ dueOn: askToday, priceSom: 5000, paidSom: 0, status: 'SHIPPED' }), labOrder({ id: 10, number: 5, clientId: 4, dueOn: '2026-11-13', priceSom: 10000, paidSom: 0 }),
    labOrder({ id: 11, number: 6, doctor: 'Асанова Г.', dueOn: '2026-11-08', priceSom: 6000, paidSom: 0 }), labOrder({ id: 12, number: 7, status: 'DONE', clientId: 6, dueOn: '2026-11-08', priceSom: undefined }),
    labOrder({ id: 13, number: 12, clientId: 4, status: 'DONE', dueOn: '2026-11-12', priceSom: undefined }),
  ],
}
export const askCabinet = { clinics: [tishClinic(5, 'Клиника Арча', [{ number: 21, status: 'IN_WORK', dueOn: '2026-11-12' }, { number: 24, status: 'SENT' }])] } as unknown as LabData['cabinet']
export const askTechs = [askTech(1, 'Азамат Пробный', { dueSom: 8000, open: 3 }), askTech(2, 'Нурия Пробная', { hereSince: '2026-11-11T03:05:00Z' }), askTech(3, 'Тимур Пробный', { role: 'COURIER' })]
export const askStock = [item(1, 'Винт M1.6', 20), item(2, 'Диск циркониевый A2', 3), item(3, 'Гипс', 10, 'кг'), item(4, 'Гипс супер', 5, 'кг')]

/** Отчёт за период, касса и рецепты — окно догружает их само; здесь одни и те же для любого месяца. */
export const askReport = {
  from: '', to: '', total: { works: 34, doneSom: 210000, gotSom: 180000, techsSom: 60000, spentSom: 35000 }, before: { works: 30, doneSom: 190000, gotSom: 150000, techsSom: 50000, spentSom: 30000 },
  clinics: [{ id: 3, name: 'Улыбка', tish: false, works: 12, reworks: 1, doneSom: 90000, gotSom: 80000, beforeSom: 1 }, { id: 4, name: 'Стоматология «Белый клык»', tish: false, works: 9, reworks: 0, doneSom: 60000, gotSom: 60000, beforeSom: 1 }],
  works: [{ name: 'Коронка циркониевая', sale: false, units: 20, som: 180000, beforeSom: 1 }, { name: 'Коронка металлокерамическая', sale: false, units: 6, som: 33000, beforeSom: 1 }, { name: 'Винир E.max', sale: false, units: 4, som: 48000, beforeSom: 1 }],
  techs: [{ id: 1, name: 'Азамат Пробный', tasks: 18, units: 22, som: 30000, inTime: 16, days: 20, beforeSom: 1 }, { id: 2, name: 'Нурия Пробная', tasks: 11, units: 12, som: 18000, inTime: 11, days: 18, beforeSom: 1 }],
  reworks: { count: 3, before: 1, lab: 2, clinic: 1, costSom: 4500, chargedSom: 0, reasons: [{ reason: 'SHADE', orders: [{}, {}] }, { reason: 'FIT', orders: [{}] }] },
}
const MONEY = {
  months: [],
  receipts: [{ clientId: 3, clientName: 'Улыбка', paidAt: '2026-11-11T05:00:00Z', som: 3000, orders: [4] }, { clientId: 4, clientName: 'Белый клык', paidAt: '2026-11-10T05:00:00Z', som: 7000, orders: [5] },
    { clientId: 3, clientName: 'Улыбка', paidAt: '2026-11-05T05:00:00Z', som: 2000, orders: [4] }],
  expenses: [{ id: 1, spentOn: '2026-11-11', som: 1200, category: 'DELIVERY', note: 'Такси' }, { id: 2, spentOn: '2026-11-09', som: 5000, category: 'MATERIALS', note: 'Гипс' }, { id: 3, spentOn: '2026-11-03', som: 20000, category: 'RENT' }],
}
const RECIPES = {
  recipes: [{ id: 1, kind: 'MIX', name: 'Гипс 4 класса', ratio: 20, vacuum: false }, { id: 2, kind: 'MIX', name: 'Паковочная масса', ratio: 25, vacuum: false },
    { id: 3, kind: 'METAL', name: 'Сплав КХС', ratio: 9, spareG: 5, vacuum: false }, { id: 4, kind: 'FIRE', name: 'Глазурь на цирконий', startC: 450, dryMin: 6, rateC: 45, endC: 820, holdMin: 1, vacuum: true }],
}
export const noTasks = { tasks: [], techs: [], rates: [], unstaged: [], works: [] }
const loaded = (path: string): unknown => path.includes('/team/') ? { salaryMonths: ['2026-10', '2026-11'], advanceSom: 0 } : path.includes('/report') ? askReport : path.includes('/money') ? MONEY : path.includes('/recipes') ? RECIPES : noTasks
export const askExtra: Record<string, unknown> = new Proxy({}, { get: (_, path) => loaded(String(path)) })

export const askWorld = (over: Partial<AskWorld> = {}): AskWorld => ({
  lang: 'ru', works: allWorks(askCabinet, askOwn), own: askOwn, techs: askTechs, stock: askStock, today: askToday, money: true, setup: true, owner: true, stage: (w) => stageName(over.lang ?? 'ru', w.stage), extra: askExtra, ...over,
})
export const askMine: MyTasks = {
  name: 'Азамат', labs: ['Проба-Лаб'], earnedSom: 5600, advanceSom: 1000, payouts: [{ id: 1, kind: 'PIECE', som: 5000, paidAt: '2026-11-03T05:00:00Z', tasks: 3 }] as MyTasks['payouts'],
  // Последний месяц — этот, ноябрь: так отдаёт сервер
  stats: { ...labStats(4), months: labStats(4).months.map((m, i) => ({ ...m, month: monthBefore('2026-11', 11 - i), som: m.som || m.units * 1200 })) }, salarySom: 0, shifts: [{ techId: 7, lab: 'Проба-Лаб' }] as MyTasks['shifts'],
  tasks: [labTask({ id: 1, number: 12, dueOn: askToday }), labTask({ id: 2, number: 13, dueOn: '2026-11-09', status: 'IN_WORK' }), labTask({ id: 3, number: 14, dueOn: '2026-11-12' }),
    labTask({ id: 4, number: 14, waiting: true, waitsFor: 'Нурия', dueOn: '2026-11-20' }), labTask({ id: 5, number: 10, status: 'DONE', doneAt: '2026-11-10T05:00:00Z' }), labTask({ id: 6, number: 15, step: 1, dueOn: '2026-11-15' })],
  free: [labTask({ id: 9, number: 30, techId: undefined }), labTask({ id: 10, number: 31, techId: undefined, clinicName: 'Улыбка' })],
}

export const plainSay = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
const spoken = (a: AskAnswer | undefined): AskAnswer => ({ ...a!, say: plainSay(a!.say) })
/** Разговор: каждая реплика — ответ на прошлую. Возвращаем последнее, что сказал Альтрон, и само дело. */
export const askTalk = (lines: readonly string[], over: Partial<AskWorld> = {}): AskAnswer => {
  const world = askWorld(over)
  return spoken(lines.reduce<AskAnswer | undefined>((last, q) => answer(q, world, last), undefined))
}
/** То же для техника: у него свои задания, выплаты и смена. */
export const techTalk = (lines: readonly string[], over: Partial<MyTasks> = {}, lang: AskWorld['lang'] = 'ru'): AskAnswer =>
  spoken(lines.reduce<AskAnswer | undefined>((last, q) => answerTech(q, { lang, mine: { ...askMine, ...over }, today: askToday, extra: askExtra }, last), undefined))

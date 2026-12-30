import { isToothNumber, LOWER_ROW, UPPER_ROW } from '../medical/dentition'
import type { TaskPatient } from '../tasks/TaskDialog'
import type { Expense, LabKind, LabOrder } from './api'
import type { PresetWork } from './fromVisit'
import type { OrderPreset } from './LabOrderDialog'
import { applianceOf, isOrtho } from './ortho'
import { teethOf, worksOf } from './text'

/** Расход на техника: готовая статья «Зуботехническая лаборатория» и свои — «Техник», «Лаборатория» (сервер — Expenses.forTechnician). */
export const forTechnician = (category?: string | null) =>
  /техник|лаборатор/i.test(category ?? '') && !/анализ|сантех|электротех|компьют|оргтех|ремонт|оборуд/i.test(category ?? '')

/** Из чего работа — как пишут в комментарии и как писать в наряде. Металлокерамика — раньше керамики. */
const MATERIALS: [RegExp, string][] = [
  [/(^|[^а-яё])м\s?[./\\-]?\s?к([^а-яё]|$)|металло\S*керам/, 'металлокерамика'],
  [/цирк|диоксид/, 'цирконий'],
  [/e[.\s-]*max|е[.\s-]*макс|имакс/, 'E-max'],
  [/(^|[^о])керами/, 'керамика'],
  [/цельнолит/, 'цельнолитая'],
  [/времен|пмма|pmma/, 'временная'],
  [/пластмас/, 'пластмасса'],
]
const DENTURES: [RegExp, string][] = [[/бюгел/, 'бюгельный'], [/нейлон/, 'нейлоновый'], [/акрил/, 'акриловый']]

/** Работы, которые названы в тексте. «Капа-ретейнер» и «съёмная пластинка» — работа ортодонта, а не капа и не протез. */
const NAMED: [LabKind, RegExp][] = [
  ['CROWN', /коронк|(^|[^а-яё])кор([^а-яё]|$)/],
  ['BRIDGE', /мост/],
  ['VENEER', /винир/],
  ['INLAY', /вкладк|культев/],
  ['DENTURE', /протез|съ?[её]мн|бюгел|нейлон/],
  ['SPLINT', /(^|[^а-яё])кап[аыу]?([^а-яё]|$)|сплинт/],
]

const FULL_ROWS = [UPPER_ROW, LOWER_ROW, [55, 54, 53, 52, 51, 61, 62, 63, 64, 65], [85, 84, 83, 82, 81, 71, 72, 73, 74, 75]]

/** Зубы от и до по дуге: 14–16 → 14, 15, 16; из разных челюстей — null. */
function span(from: number, to: number): number[] | null {
  const row = FULL_ROWS.find((r) => r.includes(from) && r.includes(to))
  if (!row) return null
  const [a, b] = [row.indexOf(from), row.indexOf(to)].sort((x, y) => x - y)
  return row.slice(a, b! + 1)
}

/** Рядом в дуге: «11.12» — два зуба, а «28.12» — дата. */
const near = (a: number, b: number) => span(a, b)?.length === 2

/**
 * Номера зубов из свободного текста: «24 зуба», «14-16», «с 34 по 36», «11, 21». Суммы, даты и «2 шт» — не зубы. Мост — всегда все
 * зубы от и до; у остальных — только соседние (14-16), а «16-26» — это два зуба, а не вся челюсть.
 */
export function teethIn(text: string, bridge = false): number[] {
  const found: number[] = []
  const add = (teeth: readonly number[]) => teeth.forEach((n) => { if (!found.includes(n)) found.push(n) })
  let rest = text.toLowerCase()
    // 28.12, 05.01.2027, 0.75 мм, 12:30, 15 000 сом, 10 шт, 20% — числа не о зубах
    .replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/g, ' ')
    .replace(/(\d+)[.,](\d+)/g, (_, a: string, b: string) => (isToothNumber(+a) && isToothNumber(+b) && (+b > 12 || near(+a, +b)) ? `${a} ${b}` : ' '))
    .replace(/\d{1,2}:\d{2}/g, ' ')
    .replace(/\d{1,3}(\s\d{3})+(?!\d)/g, ' ')
    .replace(/\d+\s*(шт|сом|мм|%|тыс|дн|день|числ|янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек)/g, ' ')
  rest = rest.replace(/(?<!\d)(\d\d)\s*(?:[-–—]|по|до)\s*(\d\d)(?!\d)/g, (all, a: string, b: string) => {
    if (!isToothNumber(+a) || !isToothNumber(+b)) return all
    const between = span(+a, +b)
    add(between && (bridge || between.length <= 4) ? between : [+a, +b])
    return ' '
  })
  for (const [n] of rest.matchAll(/(?<!\d)\d\d(?!\d)/g)) if (isToothNumber(+n)) add([+n])
  return found.sort((a, b) => a - b)
}

/** Что работа — из «м.к», «мост 14-16», «пластинка верх»: вид, из чего и зубы. Не поняли, что за работа, — вида нет: его выберет врач. */
export type ReadWork = Omit<PresetWork, 'kind'> & { kind?: LabKind }

/**
 * Расход → работа технику (владелец 2026-12-28: «расход технику написали, а в лаборатории ничего нет»): врачи пишут в комментарии
 * коротко — «24 зуба м.к», «мост 14-16 цирконий», «коронка + вкладка 36». Одно слово о материале — тоже работа: «м.к» — коронка.
 */
export function worksIn(comment?: string | null): ReadWork[] {
  const text = (comment ?? '').toLowerCase()
  if (!text.trim()) return []
  const word = (list: [RegExp, string][]) => list.find(([re]) => re.test(text))?.[1]
  const material = word(MATERIALS)
  const crown = [material, /имплант/.test(text) && 'на импланте'].filter(Boolean).join(', ') || undefined
  const ortho = isOrtho(text)
  const kinds = ortho ? [] : NAMED.filter(([, re]) => re.test(text)).map(([kind]) => kind)
  const teeth = teethIn(text, kinds.includes('BRIDGE')).join(', ')
  if (ortho) {
    const jaws = [/верх|в\/ч/.test(text) && 'верх', /низ|нижн|н\/ч/.test(text) && 'низ'].filter(Boolean)
    return [{ kind: 'ORTHO', kindNote: [applianceOf(text)!.name, ...jaws].join(', '), teeth }]
  }
  if (!kinds.length) return material || teeth ? [{ kind: material ? 'CROWN' : undefined, kindNote: material && crown, teeth }] : []
  return kinds.map((kind) => ({
    kind, teeth,
    kindNote: kind === 'DENTURE' ? word(DENTURES)
      : kind === 'INLAY' ? (/культ/.test(text) ? 'культевая' : kinds.length > 1 ? undefined : material)
        : kind === 'SPLINT' ? undefined : crown,
  }))
}

/** Расход → заготовка работы: что, материал и зубы — из комментария, врач и сумма — из расхода. */
export function orderFrom(expense: Expense, patient: TaskPatient, doctorId?: number): OrderPreset {
  const works = worksIn(expense.comment)
  return {
    patient: { id: patient.id, fullName: patient.fullName }, doctorId: expense.doctorId ?? doctorId,
    works: works.length ? works : [{ teeth: '' }], short: true, expense,
  }
}

/** Расходы на техника, у которых работы ещё нет. Работы не загрузились — пусто: не звать заводить то, что, может быть, уже есть. */
export function withoutWork(expenses: readonly Expense[] | undefined, orders: readonly LabOrder[] | undefined): Expense[] {
  if (!orders) return []
  const linked = new Set(orders.map((o) => o.expenseId))
  return (expenses ?? []).filter((x) => !x.notTechnician && forTechnician(x.category) && !linked.has(x.id))
}

/**
 * Работа, о которой этот расход: у пациента она уже записана, но без расхода, — с той же суммой, а нет такой — без суммы. Их
 * несколько — решают зубы из комментария; не решили — не угадываем.
 */
export function matchOf(expense: Expense, orders: readonly LabOrder[]): LabOrder | undefined {
  const free = orders.filter((o) => o.expenseId == null)
  const teeth = worksIn(expense.comment).flatMap((w) => teethOf(w.teeth))
  const about = (o: LabOrder) => worksOf(o).some((w) => teethOf(w.teeth).some((t) => teeth.includes(t)))
  const one = (list: LabOrder[]) => {
    const close = list.length > 1 ? list.filter(about) : list
    return close.length === 1 ? close[0] : undefined
  }
  const sum = (o: LabOrder) => o.priceSom ?? o.labPriceSom
  return one(free.filter((o) => sum(o) === expense.amountSom)) ?? one(free.filter((o) => sum(o) == null && (!teeth.length || about(o))))
}

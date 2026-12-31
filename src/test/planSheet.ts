import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import type { Schemas } from '../api/client'
import { planKind } from '../medical/planKinds'

/** Лист плана (бэкенд PlanSheet) для тестов: сервер собирает его из тех же этапов — здесь то же самое, но коротко и предсказуемо. */
type Plan = Schemas['PlanOffersPatientPlan']
type Sheet = Schemas['PlanSheet']
type Group = Schemas['PlanSheetGroup']
type Row = Schemas['PlanSheetRow']
type Stage = NonNullable<Plan['stages']>[number]
type Item = NonNullable<Stage['items']>[number]
type Lang = Sheet['lang']

/** Подписи — как в messages.properties и messages_ky.properties бэкенда (plan.sheet.label.*, plan.sheet.kind.*). */
const LABELS: Record<Lang, Record<string, string>> = {
  RU: {
    title: 'План лечения', patient: 'Пациент', born: 'Дата рождения', date: 'Дата', goals: 'Над чем работаем', explanation: 'Что это за лечение',
    doctor: 'Вас лечит', doctors: 'Вас лечат', stages: 'Лечение по этапам', byTooth: 'Лечение по зубам', byPriority: 'Что важнее сделать',
    stage: 'Этап {0}', works: 'Что сделаем', variants: 'Варианты лечения', advice: 'Рекомендует врач', picture: 'На рисунке: {0}', words: 'Простыми словами',
    total: 'Итого', full: 'Без скидки', discount: 'скидка', left: 'Осталось', debt: 'Осталось оплатить за проведённое лечение',
    byStages: 'Оплата по этапам', faq: 'Частые вопросы', can: 'Можно', cannot: 'Нельзя', next: 'Следующий шаг', book: 'Записаться', call: 'Позвонить',
    scan: 'Наведите камеру на код — откроется запись', done: 'сделано', note: 'Примечание', changes: 'План может меняться по результатам лечения.',
    changesPrices: 'Цены — на дату плана.', agree: 'С планом лечения ознакомлен(а), согласен(на).',
    agreePrices: 'С планом лечения и его стоимостью ознакомлен(а), согласен(на).', chosen: 'Выбран вариант № ____', signDoctor: 'Врач',
    printed: 'Распечатано', details: 'Подробно по зубам', now: 'сейчас', after: 'после', teeth: 'Зубы в плане',
    FILLING: 'Пломба', ENDO: 'Каналы', CROWN: 'Коронка', BRIDGE: 'Мост, протез', IMPLANT: 'Имплант', EXTRACTION: 'Удаление', OTHER: 'Другое лечение',
  },
  KY: {
    title: 'Дарылоо планы', patient: 'Бейтап', born: 'Туулган күнү', date: 'Күнү', goals: 'Дарылоонун максаты', explanation: 'Бул кандай дарылоо',
    doctor: 'Сизди дарылаган врач', doctors: 'Сизди дарылаган врачтар', stages: 'Дарылоо этаптары', byTooth: 'Дарылоо тиштер боюнча',
    byPriority: 'Кайсынысы маанилүүрөөк', stage: '{0}-этап', works: 'Эмне жасайбыз', variants: 'Дарылоо варианттары', advice: 'Врачтын сунушу',
    picture: 'Сүрөттө: {0}', words: 'Жөнөкөй сөз менен', total: 'Жалпы', full: 'Арзандатуусуз', discount: 'арзандатуу', left: 'Калганы',
    debt: 'Бүткөн дарылоо үчүн төлөнө турган калдык', byStages: 'Этаптар боюнча төлөм', faq: 'Көп берилүүчү суроолор', can: 'Болот', cannot: 'Болбойт',
    next: 'Кийинки кадам', book: 'Жазылуу', call: 'Чалуу', scan: 'Камераны кодго багыттаңыз — жазылуу ачылат', done: 'жасалды', note: 'Эскертүү',
    changes: 'План дарылоонун жүрүшүнө жараша өзгөрүшү мүмкүн.', changesPrices: 'Баалар — план түзүлгөн күнгө карата.',
    agree: 'Дарылоо планы менен тааныштым, макулмун.', agreePrices: 'Дарылоо планы жана анын баасы менен тааныштым, макулмун.',
    chosen: 'Тандалган вариант № ____', signDoctor: 'Врач', printed: 'Басып чыгарылды', details: 'Ар бир тиш боюнча толук', now: 'азыр', after: 'кийин',
    teeth: 'Пландагы тиштер', FILLING: 'Пломба', ENDO: 'Каналдар', CROWN: 'Таажы', BRIDGE: 'Көпүрө, протез', IMPLANT: 'Имплант', EXTRACTION: 'Тиш жулуу',
    OTHER: 'Башка дарылоо',
  },
}

const PRIORITIES = { URGENT: ['Срочно', 'Шашылыш'], DESIRED: ['Желательно', 'Жакында жасоо керек'], LATER: ['Можно позже', 'Кийинчерээк'] } as const

const payable = (i: Item) => (i.priceSom ?? 0) - (i.discountSom ?? 0)

function canals(n: number | undefined, lang: Lang) {
  if (!n) return undefined
  return lang === 'KY' || n === 1 ? `${n} канал` : n < 5 ? `${n} канала` : `${n} каналов`
}

/** Одинаковые процедуры — одной строкой со всеми зубами; `stage` — когда строки не по этапам. */
function rows(items: readonly (Item & { stage?: number })[], lang: Lang): Row[] {
  const out = new Map<string, Row>()
  for (const i of items) {
    const key = [i.title, i.priceSom, i.discountSom, i.canals, i.stage].join('|')
    const row: Row = out.get(key) ?? {
      stage: i.stage,
      work: planKind({ title: i.title, canals: i.canals }), title: i.title ?? '', teeth: [], count: 0, canals: canals(i.canals, lang), priority: i.priority ?? 'DESIRED',
      eachSom: i.priceSom == null ? undefined : payable(i),
    }
    row.count += 1
    if (i.tooth) row.teeth.push(i.tooth)
    if (i.priceSom != null) row.totalSom = payable(i) * row.count
    if (i.discountSom) row.fullSom = i.priceSom! * row.count
    out.set(key, row)
  }
  return [...out.values()]
}

const sum = (items: readonly Item[]) => items.reduce((all, i) => all + payable(i), 0)

function groupsOf(stages: readonly Stage[], by: Group['kind'], lang: Lang): Group[] {
  const labels = LABELS[lang]
  if (by === 'STAGE') {
    return stages.map((st) => ({
      kind: 'STAGE', number: st.stage, title: labels.stage!.replace('{0}', String(st.stage)), rows: rows((st.items ?? []).map((i) => ({ ...i, stage: undefined })), lang), totalSom: st.totalSom, done: false,
    }))
  }
  const items = stages.flatMap((st) => (st.items ?? []).map((i) => ({ ...i, stage: st.stage })))
  if (by === 'TOOTH') {
    const teeth = [...new Set(items.map((i) => i.tooth ?? 0))].sort((a, b) => (a || 99) - (b || 99))
    return teeth.map((n) => {
      const own = items.filter((i) => (i.tooth ?? 0) === n)
      const title = n ? (lang === 'KY' ? `${n}-тиш` : `Зуб ${n}`) : lang === 'KY' ? 'Бүт ооз көңдөйү' : 'Вся полость рта'
      return { kind: 'TOOTH', number: n || undefined, title, rows: rows(own, lang), totalSom: sum(own), done: false }
    })
  }
  return (Object.keys(PRIORITIES) as (keyof typeof PRIORITIES)[]).flatMap((priority) => {
    const own = items.filter((i) => (i.priority ?? 'DESIRED') === priority)
    return own.length ? [{ kind: 'PRIORITY' as const, title: PRIORITIES[priority][lang === 'KY' ? 1 : 0], priority, rows: rows(own, lang), totalSom: sum(own), done: false }] : []
  })
}

/** Лист одного плана на одном языке; `extra` — цели, врачи, вопросы, «можно / нельзя», запись. */
export function planSheet(plan: Omit<Plan, 'sheet'>, lang: Lang = 'RU', extra: Partial<Sheet> = {}): Sheet {
  const by = plan.priorities?.length ? 'PRIORITY' : 'STAGE'
  const variants = plan.variants ?? []
  const name = (n: number, title?: string) => `${lang === 'KY' ? `${n}-вариант` : `Вариант ${n}`}${title ? ` — ${title}` : ''}`
  const first = plan.stages?.[0] ?? variants[0]?.stages?.[0]
  return {
    lang, goals: [], doctors: [], summary: '', faq: [], care: [], labels: LABELS[lang], groups: groupsOf(plan.stages ?? [], by, lang),
    variants: variants.length > 1 ? variants.map((v) => ({
      id: v.id, number: v.number, label: name(v.number, v.name), recommended: false, groups: groupsOf(v.stages ?? [], by, lang), totalSom: v.totalSom,
    })) : undefined,
    next: first && { stage: first.stage, invite: lang === 'KY' ? `${first.stage}-этапка жазылыңыз` : `Запишитесь на этап ${first.stage}` },
    ...extra,
  }
}

/** План пациента с листом на обоих языках — как отдаёт сервер; `extra` — что добавить в лист по-русски и по-кыргызски. */
export const withSheet = (plan: Omit<Plan, 'sheet'>, extra: { ru?: Partial<Sheet>; ky?: Partial<Sheet> } = {}): Plan => ({
  ...plan, sheet: { ru: planSheet(plan, 'RU', extra.ru), ky: planSheet(plan, 'KY', extra.ky) },
})

/** Карточка этапа (срочности) на экране — по её заголовку. */
export const stageCard = (title: string | RegExp): HTMLElement => screen.getByRole('heading', { name: title }).closest('li')!

/** Какие процедуры подсвечены: у выбранного на рисунке зуба нажат номер в каждой его строке. */
export const markedRows = (): (string | null)[] =>
  [...document.querySelectorAll('.ps-row')].filter((row) => row.querySelector('.ps-tooth[aria-pressed=true]')).map((row) => row.querySelector('.ps-name')!.textContent)

type Step = Schemas['TreatmentStepView']

/** Лист для печати, картинки и PDF — из этапов плана, как их видит сотрудник: сделанное отдельно, итог и «осталось». */
export function staffSheet(steps: readonly Step[], { by = 'STAGE', prices = true, lang = 'RU' }: { by?: Group['kind']; prices?: boolean; lang?: Lang } = {}): Sheet {
  const priced = prices ? steps : steps.map((s) => ({ ...s, priceSom: undefined, netSom: undefined, discountSom: undefined }))
  const open = priced.filter((s) => !s.doneAt)
  const done = priced.filter((s) => s.doneAt)
  const stages = [...new Set(open.map((s) => s.stage ?? 1))].sort((a, b) => a - b).map((stage): Stage => {
    const items = open.filter((s) => (s.stage ?? 1) === stage)
    return { stage, items, totalSom: sum(items) }
  })
  const groups = groupsOf(stages, by, lang).map((g) => ({ ...g, totalSom: g.totalSom || undefined }))
  const total = sum(priced)
  const full = priced.reduce((all, s) => all + (s.priceSom ?? 0), 0)
  return {
    ...planSheet({ id: 0, totalSom: total, stages }, lang),
    groups: done.length === 0 ? groups : [...groups, {
      kind: 'DONE', title: lang === 'KY' ? 'Жасалды' : 'Уже сделано', rows: done.map((s) => ({ ...rows([{ ...s, stage: undefined }], lang)[0]!, doneOn: s.doneAt!.slice(0, 10) })), done: true,
    }],
    money: total > 0 ? { totalSom: total, fullSom: full > total ? full : undefined, leftSom: sum(open) } : undefined,
  }
}

const VIEWS: Record<string, Group['kind']> = { STAGES: 'STAGE', TEETH: 'TOOTH', PRIORITY: 'PRIORITY' }

/** GET …/plan/sheet: вид, цены и язык — из запроса (их же кладёт в `asked`); `extra` — чего в этапах нет: врачи, цели, долг, запись. */
export const sheetRoute = (steps: () => readonly Step[], extra: Partial<Sheet> | ((sheet: Sheet) => Partial<Sheet>) = {}, asked: string[] = []) =>
  http.get('*/api/patients/:id/plan/sheet', ({ request }) => {
    const query = Object.fromEntries(new URL(request.url).searchParams)
    asked.push(`${query.view} ${query.prices} ${query.lang}`)
    const sheet = staffSheet(steps(), { by: VIEWS[query.view ?? 'STAGES'], prices: query.prices !== 'false', lang: query.lang === 'ky' ? 'KY' : 'RU' })
    return HttpResponse.json({ ...sheet, ...(typeof extra === 'function' ? extra(sheet) : extra) } satisfies Sheet)
  })

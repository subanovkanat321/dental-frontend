import type { Schemas } from '../../api/client'
import { translator, type LinkLang } from '../linkPage'

export type Report = Schemas['LabReportViewsReport']

/** Отчёты лаборатории за период — ru/ky. */
const TEXTS = {
  ru: {
    title: 'Отчёты', openHint: 'По клиникам, работам и техникам за любой период. Выгрузка в Excel.', excel: 'Скачать Excel', period: 'Период', from: 'С месяца', to: 'По месяц',
    month: 'Этот месяц', prev: 'Прошлый', quarter: '3 месяца', year: '12 месяцев',
    done: 'Сдано работ: {n}', due: 'Вам должны сейчас', got: 'Получено', techs: 'Выплачено техникам', spent: 'Расходы', left: 'Осталось', was: 'до этого {v}',
    byClinic: 'По клиникам', byWork: 'По работам', byTech: 'По техникам', clinic: 'Клиника', work: 'Работа', tech: 'Техник', count: 'Работ', reworks: 'Переделок', doneSom: 'Сдано, сом', gotSom: 'Получено, сом',
    units: 'Штук', som: 'Сумма, сом', tasks: 'Заданий', techUnits: 'Единиц', earned: 'Начислено, сом', inTime: 'В срок', days: 'Дней', sale: 'со склада', empty: 'За этот период сданных работ нет.',
    note: 'Считаем работы, которые сданы в этот период. Оплату клиник, которые шлют наряды из Tish, здесь не ведём.', more: 'Показать все {n}', fresh: 'новое', profit: 'Прибыль, сом', whatWorks: 'Что сделали', whichOrders: 'Заказы', operations: 'Операции', nothing: 'За этот период ничего нет.',
    profitNote: 'Прибыль по клинике — сдано минус материалы и ставки техников. «—» — затраты по её заказам не внесены.',
    hint: 'Нажмите на строку — подробности, на заголовок — сортировка.', hintPhone: 'Нажмите на строку — подробности.', sortBy: 'Сортировка',
  },
  ky: {
    title: 'Отчёттор', openHint: 'Клиника, жумуш жана техниктер боюнча каалаган мезгил үчүн. Excel’ге чыгаруу.', excel: 'Excel жүктөө', period: 'Мезгил', from: 'Кайсы айдан', to: 'Кайсы айга чейин',
    month: 'Ушул ай', prev: 'Өткөн ай', quarter: '3 ай', year: '12 ай',
    done: 'Тапшырылган жумуш: {n}', due: 'Сизге азыр карыз', got: 'Алынды', techs: 'Техниктерге төлөндү', spent: 'Чыгымдар', left: 'Калды', was: 'мурун {v}',
    byClinic: 'Клиникалар боюнча', byWork: 'Жумуштар боюнча', byTech: 'Техниктер боюнча', clinic: 'Клиника', work: 'Жумуш', tech: 'Техник', count: 'Жумуш', reworks: 'Кайра жасоо', doneSom: 'Тапшырылды, сом', gotSom: 'Алынды, сом',
    units: 'Даана', som: 'Сумма, сом', tasks: 'Тапшырма', techUnits: 'Бирдик', earned: 'Эсептелди, сом', inTime: 'Мөөнөтүндө', days: 'Күн', sale: 'кампадан', empty: 'Бул мезгилде тапшырылган жумуш жок.',
    note: 'Ушул мезгилде тапшырылган жумуштар эсептелет. Tish’тен наряд жиберген клиникалардын төлөмүн бул жерде жүргүзбөйбүз.', more: 'Баарын көрсөтүү: {n}', fresh: 'жаңы', profit: 'Пайда, сом', whatWorks: 'Эмне жасалды', whichOrders: 'Заказдар', operations: 'Операциялар', nothing: 'Бул мезгилде эч нерсе жок.',
    profitNote: 'Клиника боюнча пайда — тапшырылган сумма минус материалдар жана техниктердин акысы. «—» — чыгымдар киргизилген эмес.',
    hint: 'Сапты басыңыз — толук маалымат, башкы сапты — иреттөө.', hintPhone: 'Сапты басыңыз — толук маалымат.', sortBy: 'Иреттөө',
  },
} satisfies Record<LinkLang, Record<string, string>>

export type ReportKey = keyof typeof TEXTS.ru
export const reportText = (lang: LinkLang) => translator<ReportKey>(TEXTS, lang)

/** «2026-11» минус n месяцев. */
export function monthBefore(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const at = y * 12 + m - 1 - n
  return `${Math.floor(at / 12)}-${String(at % 12 + 1).padStart(2, '0')}`
}

export type Period = { from: string; to: string }
export const PRESETS = ['month', 'prev', 'quarter', 'year'] as const
export const preset = (p: typeof PRESETS[number], now: string): Period =>
  p === 'month' ? { from: now, to: now } : p === 'prev' ? { from: monthBefore(now, 1), to: monthBefore(now, 1) } : { from: monthBefore(now, p === 'quarter' ? 2 : 11), to: now }

/** Сменили один конец периода — другой подвигаем, чтобы вышло от месяца до года. */
export function moved(p: Period, part: Partial<Period>): Period {
  const next = { ...p, ...part }
  if (part.from) {
    if (next.to < next.from) return { from: next.from, to: next.from }
    const last = monthBefore(next.from, -11)
    return next.to > last ? { ...next, to: last } : next
  }
  if (next.from > next.to) return { from: next.to, to: next.to }
  const first = monthBefore(next.to, 11)
  return next.from < first ? { ...next, from: first } : next
}

/** На сколько процентов больше или меньше прошлого периода; раньше не было — 'new'; показывать нечего — null. */
export function change(now: number, before: number): number | 'new' | null {
  if (before <= 0) return now > 0 ? 'new' : null
  const percent = Math.round((now - before) / before * 100)
  return percent === 0 ? null : percent
}

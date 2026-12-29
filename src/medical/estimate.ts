import type { Schemas } from '../api/client'
import { addMonths, type Row } from './installments'
import { discountAmount, payable, type StepDiscount } from './stepDiscount'

type Step = Schemas['TreatmentStepView']
type Service = Schemas['ServiceTypeView']
type Schedule = Schemas['PlanInstallmentsSchedule']

/** Работы, которые бывают из разного материала: выбор предлагаем среди услуг того же вида. */
const KINDS = ['корон', 'винир', 'вкладк', 'накладк', 'абатмент', 'протез', 'имплант'] as const
/** «Снятие коронки», «Фиксация коронки» — не выбор материала. */
const NOT_A_CHOICE = /^(снят|удал|ремонт|починк|фиксац|цемент|перебаз|коррек|осмотр|консульт)/i

/** Вид работы по названию: слово, которое стоит раньше («Коронка на имплант» — коронка). Временные и на имплантах — отдельно. */
export function workKind(title: string | null | undefined): string | null {
  const t = (title ?? '').toLowerCase()
  if (!t || NOT_A_CHOICE.test(t)) return null
  const found = KINDS.map((k) => ({ k, at: t.indexOf(k) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]
  if (!found) return null
  const onImplant = found.k !== 'имплант' && t.includes('имплант')
  return [found.k, t.includes('времен') ? 'временная' : '', onImplant ? 'на импланте' : ''].filter(Boolean).join(' ')
}

/** Одинаковые работы плана — одна строка выбора: «Коронка · 16, 46». */
export type Choice = { key: string; title: string; steps: Step[]; current: number | null; options: Service[] }

/**
 * Где можно выбрать другой материал: несделанные этапы с ценой, у которых в прайсе есть другие услуги того же вида.
 * Лечение каналов не трогаем: там цена зависит от числа каналов.
 */
export function choicesOf(steps: readonly Step[], services: readonly Service[]): Choice[] {
  const byKey = new Map<string, Choice>()
  for (const s of steps) {
    if (s.doneAt || s.priceSom == null || s.canals != null) continue
    const kind = workKind(s.title)
    if (!kind) continue
    const key = `${s.serviceTypeId ?? ''}|${s.title}|${s.priceSom}`
    const row = byKey.get(key)
    if (row) {
      row.steps.push(s)
      continue
    }
    const options = services.filter((x) => x.active && (x.priceSom ?? 0) > 0 && workKind(x.name) === kind)
      .sort((a, b) => a.priceSom! - b.priceSom! || a.name.localeCompare(b.name, 'ru'))
    if (!options.some((x) => x.id !== s.serviceTypeId)) continue
    byKey.set(key, { key, title: s.title ?? '', steps: [s], current: s.serviceTypeId ?? null, options })
  }
  return [...byKey.values()]
}

/** Строка сметы: что будет с этапом, если сохранить. */
export type Line = { step: Step; title: string; priceSom: number; offSom: number; paySom: number; service: Service | null }

/** Скидка этапа как есть (процент или сумма). */
function ownDiscount(s: Step): StepDiscount | null {
  if (!s.discountSom) return null
  return s.discountPercent != null ? { kind: 'percent', value: s.discountPercent } : { kind: 'som', value: s.discountSom }
}

/**
 * Несделанные этапы с выбранными услугами и скидкой.
 *
 * @param picked этап → выбранная услуга
 * @param percent общая скидка; null — скидки этапов как были
 */
export function linesOf(steps: readonly Step[], picked: ReadonlyMap<number, Service>, percent: number | null): Line[] {
  return steps.filter((s) => !s.doneAt).map((step) => {
    const service = picked.get(step.id) ?? null
    const priceSom = service?.priceSom ?? step.priceSom ?? 0
    const offSom = discountAmount(priceSom, percent == null ? ownDiscount(step) : { kind: 'percent', value: percent })
    return { step, service, title: service?.name ?? step.title ?? '', priceSom, offSom, paySom: priceSom - offSom }
  })
}

/** Общая скидка плана: у всех этапов с ценой одинаковый процент — он; скидок нет — 0; разные — null. */
export function commonPercent(steps: readonly Step[]): number | null {
  const priced = steps.filter((s) => !s.doneAt && (s.priceSom ?? 0) > 0)
  const all = new Set(priced.map((s) => (s.discountSom ? s.discountPercent ?? -1 : 0)))
  if (all.size > 1 || all.has(-1)) return null
  return [...all][0] ?? 0
}

/** Сколько уже заплатили за сделанное или заплатят сверх несделанного: график платежей — на весь план. */
export const doneSom = (steps: readonly Step[]) => steps.filter((s) => s.doneAt).reduce((sum, s) => sum + payable(s), 0)

/** Как платит: первый взнос в процентах и сколько платежей после него; months = 0 — сразу всё, без графика. */
export type Terms = { deposit: number; months: number }

/**
 * График: первый взнос сегодня, остальное поровну раз в месяц. Округляем до 100 сом, остаток — в первом платеже: сумма
 * графика всегда ровно сумма плана (её сверяет сервер). Нулевых платежей не бывает.
 */
export function scheduleOf(total: number, { deposit, months }: Terms, first: string): Row[] {
  if (months <= 0 || total <= 0) return []
  const wanted = Math.round((total * deposit) / 100 / 100) * 100
  const part = Math.floor((total - wanted) / months / 100) * 100
  if (part <= 0) return []
  const down = deposit > 0 ? total - part * months : 0
  if (down > 0) return [{ dueOn: first, amount: String(down) }, ...Array.from({ length: months }, (_, i) => ({ dueOn: addMonths(first, i + 1), amount: String(part) }))]
  // Без первого взноса: все платежи поровну, начиная с сегодня
  return Array.from({ length: months }, (_, i) => ({ dueOn: addMonths(first, i), amount: String(i === 0 ? total - part * (months - 1) : part) }))
}

/** Условия по сохранённому графику — чтобы ползунки стояли там, где договорились. */
export function termsOf(schedule: Schedule | undefined): Terms {
  const list = schedule?.installments ?? []
  if (list.length < 2 || !schedule?.totalSom) return { deposit: 30, months: 0 }
  return { deposit: Math.round((list[0]!.amountSom * 100) / schedule.totalSom / 5) * 5, months: list.length - 1 }
}

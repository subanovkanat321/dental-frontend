import type { Schemas } from '../api/client'
import { planKind, type PlanKind } from '../medical/planKinds'
import { qtyForTeeth } from './teethQty'

type Line = Schemas['ServiceLine']
type Service = Schemas['ServiceTypeView']
type Step = Schemas['TreatmentStepView']
type VisitTooth = Schemas['VisitToothView']
type Appointment = Schemas['AppointmentView']

/** Что предложить вписать: услуга, зубы, количество и откуда это взяли. */
export type ServiceGuess = { service: Service; teeth: number[]; qty: number; from: 'tooth' | 'last' }

/** Больше трёх кнопок — уже список, а он и так рядом — «Выберите услугу…». */
const MAX = 3

/** Работа по отметке на карте. «Кариес» и «Здоров» — то, что увидели, а не сделали: услугу не предлагаем. */
function kindsOf(t: VisitTooth): PlanKind[] {
  const canals = (t.endo != null && t.endo !== 'NONE') || (t.canals?.length ?? 0) > 0
  switch (t.state) {
    case 'MISSING': return ['EXTRACTION']
    case 'IMPLANT': return ['IMPLANT']
    case 'CROWN': return ['CROWN']
    case 'FILLING': return canals ? ['ENDO', 'FILLING'] : ['FILLING']
    case 'TREATING': return canals ? ['ENDO'] : ['ENDO', 'FILLING']
    default: return []
  }
}

/** «1 канал» → [1, 1], «2–3 канала» → [2, 3], «трёхканальный» → [3, 3]; число каналов не названо — null. */
export function canalRange(name: string): [number, number] | null {
  const s = name.toLowerCase().replace(/ё/g, 'е')
  const m = s.match(/(\d)(?:\s*[-–—]\s*(\d))?\s*-?\s*(?:х\s*)?канал/)
  if (m) return [Number(m[1]), Number(m[2] ?? m[1])]
  const word = ['одно', 'двух', 'трех', 'четырех'].findIndex((w) => s.includes(`${w}канальн`))
  return word >= 0 ? [word + 1, word + 1] : null
}

const isMilk = (tooth: number) => tooth >= 51
const isWisdom = (tooth: number) => !isMilk(tooth) && tooth % 10 === 8

/** Насколько услуга подходит; null — точно не она (молочный зуб, другое число каналов, «удаление всех зубов»). */
function score(s: Service, kind: PlanKind, tooth: VisitTooth, popular: readonly number[]): number | null {
  const name = s.name.toLowerCase().replace(/ё/g, 'е')
  let points = 0
  const milk = /молочн|временного зуба|временных зубов/.test(name)
  if (milk !== isMilk(tooth.number)) {
    if (milk) return null
  } else if (milk) points += 100
  // Временное и подготовка — не итог визита: предложим, только если другого нет
  if (/временн|снят|извлеч|перелечив|распломб|перфорац|отбелив|анестез|коррекц|починк|ремонт/.test(name) && !milk) points -= 60
  if (kind === 'ENDO') {
    const canals = tooth.canals?.length ?? 0
    const range = canalRange(s.name)
    if (range && canals > 0) {
      if (canals < range[0] || canals > range[1]) return null
      points += 80
    }
    if (/^(лечен|эндо)/.test(name)) points += 20
  }
  if (kind === 'EXTRACTION') {
    if (/всех|челюсти/.test(name)) return null
    const wisdom = /мудр|ретин|ретен|дистоп|восьм/.test(name)
    if (wisdom && !isWisdom(tooth.number)) return null
    if (wisdom) points += 50
  }
  const place = popular.indexOf(s.id)
  if (place >= 0) points += 40 - Math.min(place, 30)
  return points
}

/**
 * Что сделали на приёме, если услугу не выбрали (владелец 2026-12-30: «Альтрон подсказывает услугу по отмеченному
 * зубу и прошлому визиту»): ничего не сохраняем — врач нажимает подходящую кнопку. Без ИИ, по правилам: отметка
 * на карте («Пломба», «Каналы», «Коронка», «Удалён», «Имплант») → услуга прайса этого врача с такой же работой;
 * этап плана на этом зубе — точнее всего. Ортодонту — «как в прошлый раз»: активация повторяется из месяца в месяц.
 * Диагноз не угадываем, а нет уверенности — не предлагаем ничего.
 */
export function guessServices({ lines, teeth, services, popular, steps, last }: {
  lines: readonly Line[]; teeth: readonly VisitTooth[]; services: readonly Service[]; popular: readonly number[]
  steps?: readonly Step[]; last?: Pick<Appointment, 'serviceName'> | null
}): ServiceGuess[] {
  // Услуга без зуба уже есть — её зуб спросит «Альтрон: дописать за вас?» после приёма; вторую не навязываем
  if (lines.some((l) => l.teeth.length === 0)) return []
  const taken = new Set(lines.flatMap((l) => l.teeth))
  const marked = teeth.filter((t) => !taken.has(t.number))
  const byKind = new Map<PlanKind, VisitTooth[]>()
  for (const t of marked) for (const k of kindsOf(t)) byKind.set(k, [...(byKind.get(k) ?? []), t])
  const out: ServiceGuess[] = []
  const add = (service: Service, group: readonly VisitTooth[]) => {
    const numbers = group.map((t) => t.number).sort((a, b) => a - b)
    if (out.some((g) => g.service.id === service.id)) return
    const canals = group.reduce((n, t) => n + (t.canals?.filter((c) => c.done).length ?? 0), 0)
    out.push({ service, teeth: numbers, from: 'tooth', qty: service.perCanal && canals > 0 ? canals : qtyForTeeth(service, numbers.length) })
  }
  const perKind = byKind.size > 1 ? 1 : 2
  for (const [kind, group] of byKind) {
    const planned = (steps ?? []).filter((s) => !s.doneAt && s.serviceTypeId != null && group.some((t) => t.number === s.tooth))
      .map((s) => services.find((x) => x.id === s.serviceTypeId)).find((s) => s != null && planKind({ title: s.name, service: s }) === kind)
    if (planned) { add(planned, group); continue }
    // Зубы разные (молочный и постоянный, 1 и 3 канала) — подходит только услуга, верная для каждого
    services.filter((s) => planKind({ title: s.name, service: s }) === kind)
      .map((s) => ({ s, all: group.map((t) => score(s, kind, t, popular)) }))
      .filter((x) => x.all.every((p) => p != null))
      .map((x) => ({ s: x.s, points: Math.min(...x.all.map(Number)) }))
      .sort((a, b) => b.points - a.points)
      .slice(0, perKind)
      .forEach((x) => add(x.s, group))
  }
  if (out.length === 0 && lines.length === 0 && teeth.length === 0 && last?.serviceName) {
    const same = services.find((s) => s.name === last.serviceName && s.group === 'ORTHODONTICS')
    if (same) out.push({ service: same, teeth: [], qty: 1, from: 'last' })
  }
  return out.slice(0, MAX)
}

/**
 * Почему подсказка появилась и что сделает кнопка. Раньше было «Альтрон: похоже, вы сделали» — владелец (31.12.2026):
 * «что значит „Альтрон, вы сделали“?».
 */
export function whyGuessed(guesses: readonly ServiceGuess[]): string {
  if (guesses.some((g) => g.from === 'last')) return 'Услуга не выбрана. В прошлый раз была эта — нажмите, чтобы вписать:'
  const teeth = [...new Set(guesses.flatMap((g) => g.teeth))].sort((a, b) => a - b)
  return `${teeth.length > 1 ? 'Зубы' : 'Зуб'} ${teeth.join(', ')} ${teeth.length > 1 ? 'отмечены' : 'отмечен'}, а услуга не выбрана. Нажмите нужную, чтобы вписать:`
}

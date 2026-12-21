import { hasCanals, type ToothEndo, type ToothState } from './toothStates'

/**
 * Что за работа в этапе плана на зубе (2026-12-10, просьба врачей: «зуб в плане нарисован по лечению»): пломба, каналы,
 * коронка, мост, имплант, удаление; остальное — «другое» (на рисунке — метка плана). Определяем по названию услуги и
 * этапа (русские и кыргызские слова), признакам услуги «за канал» / «работа с каналами» и числу каналов этапа.
 */
export type PlanKind = 'FILLING' | 'ENDO' | 'CROWN' | 'BRIDGE' | 'IMPLANT' | 'EXTRACTION' | 'OTHER'

/** Порядок в легенде: от простого к сложному. */
export const PLAN_KINDS: readonly PlanKind[] = ['FILLING', 'ENDO', 'CROWN', 'BRIDGE', 'IMPLANT', 'EXTRACTION', 'OTHER']

/** Подписи легенды: у врача — по-русски (по умолчанию), у пациента — из его i18n (ru/ky). */
export type PlanWorkTexts = Record<PlanKind, string> & { done: string }

export const PLAN_WORK_RU: PlanWorkTexts = {
  FILLING: 'Пломба', ENDO: 'Каналы', CROWN: 'Коронка', BRIDGE: 'Мост', IMPLANT: 'Имплант', EXTRACTION: 'Удаление', OTHER: 'Другое лечение',
  done: 'сделано',
}

/** Услуга из прайса — что о ней знаем (название, категория, группа, признаки каналов). */
export type KindService = { name?: string | null; category?: string | null; group?: string | null; canalWork?: boolean | null; perCanal?: boolean | null }

// Порядок проверок важен: «удаление нерва» — каналы, а не удаление зуба; «коронка на имплант» — коронка; чистка, карманы,
// снятие и удаление не зуба (камень, коронка, имплант, шов) карту не меняют — «другое». Те же правила — на сервере (PlanKinds.java)
const RULES: [PlanKind, RegExp][] = [
  ['OTHER', /камн|налет|отложен|карман|кюретаж|швов|снят\S* (коронк|мост|шв)|удален\S* (коронк|мост|имплант|штифт|шв|кист)/],
  ['ENDO', /канал|эндо|пульп|периодонт|нерв|экстирпац|депульп/],
  ['EXTRACTION', /удален|удалить|экстракц|жулуу|тиш алдыр/],
  ['BRIDGE', /мост|көпүрө/],
  // Реставрация коронковой части — пломба, а не коронка на весь зуб
  ['FILLING', /коронков|реставрац/],
  ['CROWN', /коронк|винир|вкладк|таажы/],
  ['IMPLANT', /имплант/],
  ['FILLING', /пломб|кариес/],
]

export function planKind({ title, service, canals }: { title?: string | null; service?: KindService | null; canals?: number | null }): PlanKind {
  if ((canals ?? 0) > 0 || service?.perCanal || service?.canalWork) return 'ENDO'
  const text = [title, service?.name, service?.category].filter(Boolean).join(' ').toLowerCase().replace(/ё/g, 'е')
  for (const [kind, re] of RULES) if (re.test(text)) return kind
  if (service?.group === 'IMPLANTS') return 'IMPLANT'
  return 'OTHER'
}

/** Работа по зубу: что ещё в плане и что уже сделано. */
export type ToothWork = { plan: readonly PlanKind[]; done: readonly PlanKind[] }

type StepLike = { tooth?: number | null; title?: string | null; doneAt?: string | null; serviceTypeId?: number | null; canals?: number | null }

/** Работа по зубам из этапов плана (этапы без зуба — пропускаем). */
export function toothWork(steps: readonly StepLike[] | undefined, serviceOf?: (id?: number | null) => KindService | undefined): Map<number, ToothWork> {
  const out = new Map<number, { plan: PlanKind[]; done: PlanKind[] }>()
  for (const s of steps ?? []) {
    if (s.tooth == null) continue
    const kind = planKind({ title: s.title, service: serviceOf?.(s.serviceTypeId), canals: s.canals })
    const w = out.get(s.tooth) ?? { plan: [], done: [] }
    const list = s.doneAt ? w.done : w.plan
    if (!list.includes(kind)) list.push(kind)
    out.set(s.tooth, w)
  }
  return out
}

/** Что из плана рисуем цветом плана (CSS — data-plan="crown endo"). */
export type PlanPart = 'filling' | 'endo' | 'crown' | 'implant' | 'extract' | 'other'

/**
 * Зуб «каким станет после плана»: состояние и каналы для рисунка, какие части — цветом плана, есть ли сделанное (✓).
 * Имплант — винт вместо корня; удаление в плане — бледный зуб с красным крестом, сделанное — «нет зуба»; коронка и мост —
 * коронкой; пломба — на здоровом, кариозном и лечащемся зубе; каналы — запломбированными (кроме импланта и удалённого).
 */
export function afterPlan(state: ToothState | null | undefined, endo: ToothEndo | null | undefined, work: ToothWork) {
  const planned = (k: PlanKind) => work.plan.includes(k)
  const has = (k: PlanKind) => planned(k) || work.done.includes(k)
  let s: ToothState = state ?? 'HEALTHY'
  let e: ToothEndo | null = endo ?? null
  const parts: PlanPart[] = []
  if (has('IMPLANT')) {
    s = 'IMPLANT'
    e = null
    if (planned('IMPLANT')) parts.push('implant')
  } else if (work.done.includes('EXTRACTION')) {
    s = 'MISSING'
    e = null
  } else {
    if (planned('EXTRACTION')) parts.push('extract')
    if (has('CROWN') || has('BRIDGE')) {
      s = 'CROWN'
      if (planned('CROWN') || planned('BRIDGE')) parts.push('crown')
    } else if (has('FILLING') && (s === 'HEALTHY' || s === 'CARIES' || s === 'TREATING' || s === 'FILLING')) {
      s = 'FILLING'
      if (planned('FILLING')) parts.push('filling')
    }
    if (has('ENDO') && hasCanals(s)) {
      e = 'CANALS_FILLED'
      if (planned('ENDO')) parts.push('endo')
    }
  }
  if (planned('OTHER') && parts.length === 0) parts.push('other')
  return { state: s, endo: e, parts, done: work.done.length > 0 }
}

/**
 * Подсказка «какое состояние поставить зубу» по работе, которую делают на приёме или ведут по плану: каналы (в том числе
 * «Лечение периодонтита») — «Лечится», пока врач не закончит и сам не поставит «Пломба»; пломба, коронка, имплант, удаление —
 * своё состояние. Мост и «другое» — без подсказки (зависит от зуба). Если несколько работ — главная: удаление, имплант, каналы,
 * коронка, пломба.
 */
export function suggestedState(plan: readonly PlanKind[] | undefined): ToothState | null {
  if (!plan?.length) return null
  if (plan.includes('EXTRACTION')) return 'MISSING'
  if (plan.includes('IMPLANT')) return 'IMPLANT'
  if (plan.includes('ENDO')) return 'TREATING'
  if (plan.includes('CROWN')) return 'CROWN'
  if (plan.includes('FILLING')) return 'FILLING'
  return null
}

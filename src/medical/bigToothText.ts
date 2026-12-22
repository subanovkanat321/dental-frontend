import { toothTitle } from '../atlas/fdi'
import { afterPlan, type PlanKind } from './planKinds'
import type { Canal } from './canals'
import { hasCanals, hasSurfaces, surfaceName, SURFACES, type Surface, type ToothEndo, type ToothState } from './toothStates'

/** Что рисует «большой зуб» (BigTooth.tsx, tooth3d/scene.ts): состояние, поверхности и каналы с карты. */
export interface BigToothLook {
  state?: ToothState | null
  surfaces?: readonly Surface[] | null
  endo?: ToothEndo | null
  canals?: readonly Canal[] | null
}

const PRIMARY = ['центральный резец', 'боковой резец', 'клык', 'первый моляр', 'второй моляр']

/** «первый моляр, низ слева»; молочный — «молочный клык, верх справа». */
export function toothName(n: number): string {
  const q = Math.floor(n / 10), p = n % 10
  if (q >= 5 && q <= 8) {
    const jaw = q === 5 || q === 6 ? 'верх' : 'низ'
    const side = q === 5 || q === 8 ? 'справа' : 'слева'
    return `молочный ${PRIMARY[p - 1] ?? 'зуб'}, ${jaw} ${side}`
  }
  return toothTitle(n, 'ru').replace(/^\d+ — /, '')
}

/**
 * Цвета «большого зуба» — как у схемы зубов в тёмной теме (tokens.css, --tooth-*): «коричневое = кариес» везде одно.
 * Здесь, а не в tooth3d/scene.ts: подписи цветов — в основном чанке, сцена с three.js — в своём.
 */
export const TOOTH3D_COLORS = {
  // Кариес — почти чёрный, как его видит пациент в зеркале (2026-12-17, владелец: «кариес надо чёрным»)
  caries: '#2B1A12',
  // Очищенная полость после удаления кариеса — ямка открытого дентина: приглушённая и темнее эмали, но не чёрная, как кариес
  // (ярко-жёлтая #D2A562 выглядела подсветкой, владелец, 2026-12-18)
  cavity: '#6B5440',
  filling: '#36C2C5',
  treating: '#F2B04D',
  crown: '#EEF2FA',
  pulp: '#F08A9C',
  endo: '#B394F0',
  implant: '#C9D6D8',
  missing: '#3F5866',
} as const
const C = TOOTH3D_COLORS

/** Подписи цветов на 3D — только то, что есть на этом зубе. */
export function legendOf(n: number, look: BigToothLook): { color: string; text: string }[] {
  const state = look.state ?? 'HEALTHY'
  const out: { color: string; text: string }[] = []
  const where = hasSurfaces(state) && look.surfaces?.length
    ? `: ${SURFACES.filter((s) => look.surfaces!.includes(s)).map((s) => surfaceName(s, n)).join(', ')}` : ''
  if (state === 'CARIES') out.push({ color: C.caries, text: `Кариес${where}` })
  if (state === 'TREATING') out.push({ color: C.treating, text: `Лечится${where}` })
  if (state === 'FILLING') out.push({ color: C.filling, text: `Пломба${where}` })
  if (state === 'CROWN') out.push({ color: C.crown, text: 'Коронка' })
  if (state === 'IMPLANT') out.push({ color: C.implant, text: 'Имплант с коронкой' })
  if (state === 'MISSING') out.push({ color: C.missing, text: 'Зуба нет — заштрихован только контур' })
  if (hasCanals(state)) {
    const endo = look.endo ?? 'NONE'
    out.push(endo === 'CANALS_FILLED' ? { color: C.endo, text: 'Каналы запломбированы' }
      : endo === 'PULP_REMOVED' ? { color: C.endo, text: 'Нерв удалён, каналы пустые' }
        : { color: C.pulp, text: 'Живой нерв (пульпа)' })
  }
  return out
}

/** Шаг рассказа «Как лечили»: сцена (tooth3d/scene.ts) знает, как показать каждый ключ. */
export type StoryStep = 'caries' | 'clean' | 'pulpitis' | 'nerve' | 'canals' | 'fill' | 'prep' | 'crown' | 'socket' | 'extract' | 'implant' | 'implantCrown'

/**
 * Шаги, которые видны только в разрезе: нерв и каналы лежат внутри зуба. Остальные (кариес, очистка, пломба, коронка) —
 * на поверхности: в разрезе пятна и полость срезаны вместе с половиной зуба, поэтому на них зуб снова целый.
 */
export const CUT_STEPS: ReadonlySet<StoryStep> = new Set<StoryStep>(['pulpitis', 'nerve', 'canals'])

const STORY_TEXT: Record<StoryStep, string> = {
  caries: 'Был кариес — бактерии разрушали эмаль',
  clean: 'Кариес убрали, зуб очистили',
  pulpitis: 'Воспалился нерв зуба — от этого была боль',
  nerve: 'Воспалённый нерв убрали',
  canals: 'Каналы очистили и запломбировали до самой верхушки корня',
  fill: 'Поставили пломбу — зуб снова целый',
  prep: 'Зуб подготовили под коронку или винир',
  crown: 'Надели коронку или винир — они защищают зуб и возвращают ему вид',
  socket: 'На этом месте зуба не было',
  implant: 'Поставили имплант — искусственный корень из титана',
  implantCrown: 'На имплант надели коронку — как настоящий зуб',
  extract: 'Зуб удалили — на его месте остался только контур',
}

/** Шаги «как будем лечить» — в будущем времени, врачу (план пациента — свои тексты в patient/i18n, ru/ky). */
export const PLAN_STORY_TEXT: Record<StoryStep, string> = {
  caries: 'Сейчас кариес — бактерии разрушают зуб',
  clean: 'Уберём кариес и очистим зуб',
  pulpitis: 'Нерв зуба воспалён — отсюда боль',
  nerve: 'Уберём больной нерв — под анестезией, без боли',
  canals: 'Очистим каналы и запломбируем до самой верхушки корня',
  fill: 'Поставим пломбу — зуб снова целый',
  prep: 'Подготовим зуб под коронку или винир',
  crown: 'Наденем коронку или винир — они защитят зуб и вернут ему вид',
  socket: 'Сейчас на этом месте зуба нет',
  extract: 'Удалим зуб, который уже не спасти',
  implant: 'Поставим имплант — искусственный корень из титана',
  implantCrown: 'На имплант наденем коронку — как настоящий зуб',
}

/**
 * «Как будем лечить» (2026-12-17): по зубу сейчас и работам плана на нём — шаги и каким зуб станет (для 3D: сцена
 * рисует итог, рассказ ведёт к нему от «сейчас»). Только «другое» лечение — шагов нет, кнопки не будет.
 */
export function planStory(now: BigToothLook, kinds: readonly PlanKind[]): { steps: StoryStep[]; look: BigToothLook } {
  const state = now.state ?? 'HEALTHY'
  const has = (k: PlanKind) => kinds.includes(k)
  const after = afterPlan(state, now.endo, { plan: kinds, done: [] })
  const steps: StoryStep[] = []
  const gone = state === 'MISSING' || state === 'IMPLANT'
  if (has('IMPLANT')) steps.push(gone ? 'socket' : 'extract', 'implant', 'implantCrown')
  else if (has('EXTRACTION') && !gone) steps.push('extract')
  else if (!gone) {
    const decay = state === 'CARIES' || state === 'TREATING'
    if (has('FILLING') || (decay && (has('ENDO') || has('CROWN') || has('BRIDGE')))) steps.push('caries', 'clean')
    if (has('ENDO') && hasCanals(state)) steps.push('pulpitis', 'nerve', 'canals')
    if (has('FILLING') && after.state === 'FILLING') steps.push('fill')
    if (has('CROWN') || has('BRIDGE')) steps.push('prep', 'crown')
  }
  // Удаление без импланта: итог — «зуба нет», контур для ориентира
  const state2 = has('EXTRACTION') && !has('IMPLANT') && !gone ? 'MISSING' : after.state
  const surfaces = now.surfaces?.length ? now.surfaces : null
  return { steps, look: { state: state2, surfaces, endo: state2 === 'MISSING' ? null : after.endo } }
}

/**
 * «Как лечили» (2026-12-16): по тому, что сейчас на карте, — шаги лечения простыми словами, для пациента. Порядок —
 * как у врача: убрать кариес, потом каналы, потом пломба или коронка; удалённый — «зуб удалили». Лечить нечего (здоров, кариес ещё не лечили) —
 * пусто, кнопки не будет.
 */
export function treatmentStory(look: BigToothLook): { step: StoryStep; text: string }[] {
  const state = look.state ?? 'HEALTHY'
  const endo = hasCanals(state) ? look.endo ?? 'NONE' : 'NONE'
  const steps: StoryStep[] = []
  if (state === 'IMPLANT') steps.push('socket', 'implant', 'implantCrown')
  // Удалён (2026-12-17, владелец: «в 3D здоровый зуб стоит»): зуб на месте и тает до контура — видно, что его удалили
  else if (state === 'MISSING') steps.push('extract')
  else {
    if (state === 'FILLING') steps.push('caries', 'clean')
    if (endo !== 'NONE') steps.push('pulpitis', 'nerve')
    if (endo === 'CANALS_FILLED') steps.push('canals')
    if (state === 'FILLING') steps.push('fill')
    if (state === 'CROWN') steps.push('prep', 'crown')
  }
  return steps.map((step) => ({ step, text: STORY_TEXT[step] }))
}

import type { Schemas } from '../api/client'
import { canalCount, canalsLeft, canalsText, type Canal } from './canals'

export type ToothState = NonNullable<Schemas['ToothView']['state']>

/** Поверхность зуба (V161): код в API латиницей, по-русски — {@link surfaceLetter}. */
export type Surface = NonNullable<Schemas['ToothView']['surfaces']>[number]

/** Состояние зуба: подпись и значок — на карте зубов, в «Проверьте» шаблона и в списке «Альтрона». */
export const TOOTH_STATES: Record<ToothState, [string, string]> = {
  HEALTHY: ['Здоров', '⚪'],
  CARIES: ['Кариес', '🟤'],
  TREATING: ['Лечится', '🟠'],
  FILLING: ['Пломба', '🔵'],
  CROWN: ['Коронка', '👑'],
  IMPLANT: ['Имплант', '🔩'],
  MISSING: ['Удалён', '✖️'],
}

/** Что в каналах (V296): отдельно от состояния — зуб бывает «Коронка» и «Каналы запломбированы» сразу. */
export type ToothEndo = NonNullable<Schemas['ToothView']['endo']>

/** Каналы: подпись в редакторе и легенде. NONE — ничего не отмечено. */
export const TOOTH_ENDO: Record<ToothEndo, string> = {
  NONE: 'Каналы не отмечены',
  PULP_REMOVED: 'Пульпа удалена',
  CANALS_FILLED: 'Каналы запломбированы',
}

/** У удалённого зуба и импланта каналов нет — кнопок каналов не показываем (сервер их очищает). */
export function hasCanals(state?: ToothState | null): boolean {
  return state !== 'MISSING' && state !== 'IMPLANT'
}

/** «каналы запломбированы» — строчными, для текста после состояния; нет каналов — ''. */
export function endoText(endo?: ToothEndo | null): string {
  return endo && endo !== 'NONE' ? TOOTH_ENDO[endo].toLowerCase() : ''
}

/** Порядок записи, как пишут врачи: «МОД», а не «ДОМ». */
export const SURFACES: Surface[] = ['M', 'O', 'D', 'B', 'L']

/** Поверхности отмечают только у кариеса, лечения и пломбы: коронка, имплант и удалённый — весь зуб (сервер очищает). */
export const WITH_SURFACES: readonly ToothState[] = ['CARIES', 'TREATING', 'FILLING']

export function hasSurfaces(state?: ToothState | null): boolean {
  return state != null && WITH_SURFACES.includes(state)
}

/** Резцы и клыки (позиции 1–3): вместо окклюзионной — режущий край. */
function isFront(n: number): boolean {
  return n % 10 <= 3
}

function isUpper(n: number): boolean {
  const q = Math.floor(n / 10)
  return q === 1 || q === 2 || q === 5 || q === 6
}

/** Буква поверхности по-русски: О (у передних — Р), М, Д, В, Я (нижние) / Н (верхние). Без номера — общая «Я/Н». */
export function surfaceLetter(s: Surface, n?: number): string {
  switch (s) {
    case 'M': return 'М'
    case 'O': return n == null ? 'О' : isFront(n) ? 'Р' : 'О'
    case 'D': return 'Д'
    case 'B': return 'В'
    case 'L': return n == null ? 'Я/Н' : isUpper(n) ? 'Н' : 'Я'
  }
}

/** Полное название — для подсказок и скринридера. */
export function surfaceName(s: Surface, n?: number): string {
  switch (s) {
    case 'M': return 'мезиальная'
    case 'O': return n == null ? 'окклюзионная (режущий край)' : isFront(n) ? 'режущий край' : 'окклюзионная'
    case 'D': return 'дистальная'
    case 'B': return n == null ? 'вестибулярная' : isFront(n) ? 'вестибулярная (губная)' : 'вестибулярная (щёчная)'
    case 'L': return n == null ? 'оральная (язычная / нёбная)' : isUpper(n) ? 'нёбная' : 'язычная'
  }
}

/** «МО», «РД», «ОН» — в порядке записи; пусто — ''. */
export function surfacesText(n: number, surfaces?: readonly Surface[] | null): string {
  if (!surfaces?.length) return ''
  return SURFACES.filter((s) => surfaces.includes(s)).map((s) => surfaceLetter(s, n)).join('')
}

/** «Кариес (МО)» — состояние со стандартной записью поверхностей; с каналами — «Пломба (МО), каналы запломбированы». */
export function stateText(n: number, state: ToothState, surfaces?: readonly Surface[] | null, endo?: ToothEndo | null): string {
  const parts = hasSurfaces(state) ? surfacesText(n, surfaces) : ''
  const canals = hasCanals(state) ? endoText(endo) : ''
  // Здоровый зуб с удалённой пульпой — главное каналы, «Здоров» лишнее
  if (state === 'HEALTHY' && canals) return canals[0]!.toUpperCase() + canals.slice(1)
  return `${TOOTH_STATES[state][0]}${parts ? ` (${parts})` : ''}${canals ? `, ${canals}` : ''}`
}

/** Подпись зуба для диктора и подсказки с числом каналов (V332): «Пломба, каналы запломбированы, 3 канала». */
export function withCanals(text: string, state: ToothState | null | undefined, canals?: readonly Canal[] | null): string {
  return canals?.length && hasCanals(state) ? `${text}, ${canalsLeft(canals) || canalCount(canals.length)}` : text
}

/**
 * Что сделали с зубом на приёме: «36 · Пломба (МО) · светоотверждаемая» — в карточке приёма, истории и «Продолжении лечения»;
 * с каналами этого приёма (V332) — «26 · Лечится, пульпа удалена · 3 канала · МВ 20,5 · ДВ 20 · Н 22 мм».
 */
export function visitToothText(t: Schemas['VisitToothView'], withNote = true): string {
  const n = t.number
  return [t.number, stateText(n, t.state ?? 'HEALTHY', t.surfaces, t.endo), canalsText(t.canals), withNote ? t.note : null].filter(Boolean).join(' · ')
}

export type Side = 'top' | 'right' | 'bottom' | 'left'

/** Какая поверхность с какой стороны кружка у зуба n (FDI). */
export function surfaceLayout(n?: number): Record<Side, Surface> {
  const q = n == null ? 0 : Math.floor(n / 10)
  const upper = n == null || q === 1 || q === 2 || q === 5 || q === 6
  // Правая сторона пациента (четверти 1 и 4) — слева на экране: середина ряда от неё справа
  const patientRight = q === 1 || q === 4 || q === 5 || q === 8
  return {
    top: upper ? 'B' : 'L',
    bottom: upper ? 'L' : 'B',
    left: patientRight ? 'D' : 'M',
    right: patientRight ? 'M' : 'D',
  }
}

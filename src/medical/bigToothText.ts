import { toothTitle } from '../atlas/fdi'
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
  caries: '#9A5220',
  filling: '#36C2C5',
  treating: '#F2B04D',
  crown: '#E9C47A',
  pulp: '#F08A9C',
  endo: '#B394F0',
  implant: '#C9D6D8',
  missing: '#8090A8',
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
  if (state === 'MISSING') out.push({ color: C.missing, text: 'Зуба нет — контур для ориентира' })
  if (hasCanals(state)) {
    const endo = look.endo ?? 'NONE'
    out.push(endo === 'CANALS_FILLED' ? { color: C.endo, text: 'Каналы запломбированы' }
      : endo === 'PULP_REMOVED' ? { color: C.endo, text: 'Нерв удалён, каналы пустые' }
        : { color: C.pulp, text: 'Живой нерв (пульпа)' })
  }
  return out
}

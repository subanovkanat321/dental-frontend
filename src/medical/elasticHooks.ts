import type { Variant, Side } from './ortho'

/** Сторона пациента: на экране врача правая слева, как на карте зубов. */
export type HookSide = 'RIGHT' | 'LEFT'
export type Hooks = Record<HookSide, number[]>

const QUADRANTS: Record<HookSide, [number, number]> = { RIGHT: [1, 4], LEFT: [2, 3] }
export const sideOf = (tooth: number): HookSide => (tooth < 20 || tooth >= 40 ? 'RIGHT' : 'LEFT')
export const isUpper = (tooth: number) => tooth < 30

/** Обычная схема тяги: номера зубов от середины, сверху и снизу. Врач может поправить. */
const USUAL: Partial<Record<Variant, [number[], number[]]>> = {
  CLASS_II: [[3], [6]], CLASS_III: [[6], [3]], VERTICAL: [[3], [3]], TRIANGLE: [[3], [3, 4]], CROSS: [[6], [6]],
}

export function usualHooks(variant: Variant | '', side: Side | ''): Hooks {
  const usual = variant ? USUAL[variant] : undefined
  const of = (s: HookSide) => (!usual || !side || (side !== 'BOTH' && side !== s) ? []
    : [...usual[0].map((n) => QUADRANTS[s][0] * 10 + n), ...usual[1].map((n) => QUADRANTS[s][1] * 10 + n)])
  return { RIGHT: of('RIGHT'), LEFT: of('LEFT') }
}

/** Обход без пересечений: верхние от середины назад, нижние обратно к середине. */
export const ordered = (teeth: readonly number[]) => [
  ...teeth.filter(isUpper).sort((a, b) => a - b), ...teeth.filter((t) => !isUpper(t)).sort((a, b) => b - a)]

/** «13-46,23-36»; на стороне меньше двух зубов — цеплять не за что, её не пишем. */
export const hooksText = (h: Hooks) => [h.RIGHT, h.LEFT].filter((t) => t.length > 1).map((t) => ordered(t).join('-')).join(',')

export function parseHooks(text?: string | null): Hooks {
  const h: Hooks = { RIGHT: [], LEFT: [] }
  for (const chain of (text ?? '').split(',')) {
    const teeth = chain.split('-').map(Number).filter((t) => t > 10)
    if (teeth.length) h[sideOf(teeth[0]!)] = teeth
  }
  return h
}

/** Больше четырёх зубов одной резинкой не цепляют. */
export function toggleHook(h: Hooks, tooth: number): Hooks {
  const side = sideOf(tooth)
  const now = h[side]
  if (now.includes(tooth)) return { ...h, [side]: now.filter((t) => t !== tooth) }
  return now.length >= 4 ? h : { ...h, [side]: ordered([...now, tooth]) }
}

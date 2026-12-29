import type { Schemas } from '../api/client'

export type OrthoModel = Schemas['OrthoModelsModel']

/** Зубы от первого моляра до первого моляра — как в карте: слева на экране правая сторона пациента. */
export const UPPER = [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26]
export const LOWER = [46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36]

const FRONT = 3 // клык
const NO_MOLARS = 5 // второй премоляр

/** Нормы Болтона (1958): передняя шестёрка 77,2 ± 1,65 %, все двенадцать 91,3 ± 1,91 %. */
export const NORMS = { anterior: { mean: 77.2, sd: 1.65 }, overall: { mean: 91.3, sd: 1.91 } }

export type Widths = Record<string, number | undefined>

export interface Ratio {
  percent: number
  /** Где зубы крупнее, чем нужно паре, и на сколько мм */
  excess: { jaw: 'UPPER' | 'LOWER'; mm: number }
  /** В пределах одного отклонения — норма, двух — небольшое, дальше — заметное */
  level: 'ok' | 'small' | 'big'
}

const digit = (n: number) => n % 10

/** Сумма ширин; хоть один зуб не измерен — null: по неполному ряду соотношение неверное. */
function sum(teeth: number[], w: Widths): number | null {
  let total = 0
  for (const n of teeth) {
    const mm = w[n]
    if (mm == null) return null
    total += mm
  }
  return total
}

const upTo = (teeth: number[], last: number) => teeth.filter((n) => digit(n) <= last)

export const round1 = (n: number) => Math.round(n * 10) / 10

function ratio(w: Widths, last: number, norm: { mean: number; sd: number }): Ratio | null {
  const upper = sum(upTo(UPPER, last), w)
  const lower = sum(upTo(LOWER, last), w)
  if (!upper || !lower) return null
  const percent = (lower / upper) * 100
  const off = Math.abs(percent - norm.mean)
  return {
    percent: round1(percent),
    excess: percent > norm.mean
      ? { jaw: 'LOWER', mm: round1(lower - (upper * norm.mean) / 100) }
      : { jaw: 'UPPER', mm: round1(upper - (lower * 100) / norm.mean) },
    level: off <= norm.sd ? 'ok' : off <= 2 * norm.sd ? 'small' : 'big',
  }
}

export const anteriorRatio = (w: Widths) => ratio(w, FRONT, NORMS.anterior)
export const overallRatio = (w: Widths) => ratio(w, 6, NORMS.overall)

/** Место в дуге минус сумма ширин от премоляра до премоляра: меньше нуля — места не хватает. */
export function spaceLeft(teeth: number[], w: Widths, space?: number): number | null {
  const need = sum(upTo(teeth, NO_MOLARS), w)
  return space == null || need == null ? null : round1(space - need)
}

/** «8,5» и «8.5» → 8.5; пусто или не число — undefined. */
export function parseMm(text: string | undefined): number | undefined {
  const t = (text ?? '').trim().replace(',', '.')
  if (!t) return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined
}

/** 8.5 → «8,5» */
export const mmText = (n: number) => String(round1(n)).replace('.', ',')

export function ratioText(r: Ratio): string {
  if (r.level === 'ok') return 'в норме'
  const jaw = r.excess.jaw === 'UPPER' ? 'верхние' : 'нижние'
  return `${jaw} зубы шире на ${mmText(r.excess.mm)} мм`
}

export function spaceText(mm: number): string {
  if (mm === 0) return 'места ровно столько, сколько нужно'
  return mm < 0 ? `не хватает ${mmText(-mm)} мм` : `лишнее ${mmText(mm)} мм`
}

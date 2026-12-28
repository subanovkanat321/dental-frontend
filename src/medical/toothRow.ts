import { isPrimaryTooth } from './dentition'
import { ROW_TEETH, type RowTooth } from './toothRow.gen'
import { isUpperJaw, pictures } from './toothSprites'

/**
 * Зубы для ряда на листе плана (print/PlanPanoChart): у каждого места своя форма, все в одном масштабе и одном свете, корень
 * полупрозрачный — сквозь него видна десна (scripts/tooth-row.mjs). Картинки грузит только лист: карте зубов они не нужны.
 */
const FILES = import.meta.glob<string>('../assets/teeth/row/*.webp', { eager: true, query: '?url', import: 'default' })

/** Молочные — формой постоянных, мельче: место от середины → чья форма и масштаб (4 и 5 у молочных — моляры). */
const PRIMARY: Record<number, [number, number]> = { 1: [1, 0.78], 2: [2, 0.78], 3: [3, 0.8], 4: [6, 0.68], 5: [6, 0.82] }

export type RowArt = RowTooth & { shape: string; url: string; scale: number }
const ready = new Map<number, RowArt>()

export function rowArt(n: number): RowArt {
  const known = ready.get(n)
  if (known) return known
  const place = n % 10
  const [form, scale] = isPrimaryTooth(n) ? PRIMARY[place]! : [place, 1]
  const shape = `${isUpperJaw(n) ? 'u' : 'l'}${form}` as keyof typeof ROW_TEETH
  const art: RowArt = { ...ROW_TEETH[shape], shape, url: FILES[`../assets/teeth/row/${shape}.webp`]!, scale }
  ready.set(n, art)
  return art
}

const row = pictures(Object.values(FILES))

/** false — картинки ряда не загрузились: рисуем картинками карты зубов. */
export const useRowOk = row.useOk

/** Для тестов: как будто картинки не загрузились / снова загружаются. */
export const setRowStatusForTest = row.set

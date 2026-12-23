import { plural } from '../../lib/plural'
import type { Line, Stocktake } from './api'

/** Что считали: «Весь склад», «Общий склад · товары», «Склад: Айбек Асанов · материалы». */
export function scopeTitle(s: Pick<Stocktake, 'owner' | 'doctorName' | 'kind'>): string {
  const stock = s.owner === 'SHARED' ? 'Общий склад' : s.owner === 'DOCTOR' ? `Склад: ${s.doctorName ?? 'врач'}` : 'Весь склад'
  return s.kind ? `${stock} · ${s.kind === 'GOODS' ? 'товары' : 'материалы'}` : stock
}

/** «3 позиции», «5 позиций» — слово к числу (именительный: «без суммы: 3 позиции»). */
export const positions = (n: number) => plural(n, 'позиция', 'позиции', 'позиций')
/** То же после «у»: «у 1 позиции», «у 3 позиций». */
export const ofPositions = (n: number) => plural(n, 'позиции', 'позиций', 'позиций')

/** Расхождение словами: «сошлось», «−3 шт» (недостача), «+2 шт» (излишек). Минус — типографский, как в остальном складе. */
export function diffText(diff: number, unit: string): string {
  return diff === 0 ? 'сошлось' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${unit}`
}

export const diffTone = (diff: number | null) => (diff == null || diff === 0 ? 'hint' : diff < 0 ? 'tone-bad' : 'tone-ok')

/** Что в поле «Факт»: пусто — не считали; число; 'bad' — не целое число от 0 до 100 000. */
export function parseFact(text: string | undefined, max: number): number | null | 'bad' {
  const v = (text ?? '').trim()
  if (v === '') return null
  if (!/^\d+$/.test(v)) return 'bad'
  const n = Number(v)
  return n > max ? 'bad' : n
}

/** Остаток позиции в учёте изменился после начала инвентаризации (списали, приняли поставку). */
export const changedAfterStart = (l: Line) => !l.gone && l.current != null && l.current !== l.expected

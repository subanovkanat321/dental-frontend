import type { Schemas } from '../../api/client'

/** Цвета резиночек из журнала ортодонта («Лигатуры»: прозрачные, серые, синие, …) → цвет на 3D-замочках. */
const HEX: readonly [RegExp, string][] = [
  [/прозрач/i, '#dfe9ee'], [/сер/i, '#9aa4ad'], [/голуб/i, '#59b7f0'], [/син/i, '#2f5fd0'], [/розов/i, '#f58db8'],
  [/красн/i, '#e0323c'], [/фиолет|сирен/i, '#8a4fd6'], [/зел[её]н/i, '#2fb465'], [/ч[её]рн/i, '#1d1f24'],
  [/оранж/i, '#f58a2e'], [/жёлт|желт/i, '#f2d13a'], [/бел/i, '#ffffff'],
]

type Part = Schemas['PatientBracesPart']

/** Цвет первой найденной резиночки в тексте («синие, розовые» → синий); нет цвета — прозрачные, как ставят чаще всего. */
export function ligatureHex(detail?: string | null): string {
  const text = detail ?? ''
  let best: { at: number; hex: string } | null = null
  for (const [re, hex] of HEX) {
    const at = text.search(re)
    if (at >= 0 && (!best || at < best.at)) best = { at, hex }
  }
  return best?.hex ?? HEX[0]![1]
}

/** Резиночки на верхней и нижней челюсти из того, что стоит сейчас; металлические лигатуры и самолигирующие брекеты — без резиночек. */
export function ligaturesOf(active: readonly Part[]): { upper: string | null; lower: string | null } {
  const pick = (jaw: 'UPPER' | 'LOWER') => {
    const p = active.find((x) => x.kind === 'LIGATURE' && x.jaw === jaw)
    return p && (p.variant === 'ELASTIC' || p.variant == null) ? ligatureHex(p.detail) : null
  }
  return { upper: pick('UPPER'), lower: pick('LOWER') }
}

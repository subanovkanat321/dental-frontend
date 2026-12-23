/** Расчёты шара «Альтрона» (voice/Orb.tsx) — отдельно от компонента: их проверяют тесты без холста. */

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking'

export type Rgb = [number, number, number]

/** «#3CC6B9» → [60, 198, 185]; не цвет — запасной. */
export function hexRgb(hex: string, fallback: Rgb): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return fallback
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/**
 * Насколько «громко» шар должен двигаться сейчас, 0…1. Есть измеренная громкость — она; нет (голос устройства,
 * распознавание браузера) — спокойное движение по состоянию: слушает — дышит, думает — ровно, говорит — волной речи.
 */
export function orbTarget(state: OrbState, measured: number | null, seconds: number): number {
  if (state === 'idle') return 0.05
  if (state === 'thinking') return 0.22
  if (measured != null) return Math.max(0.08, Math.min(1, measured))
  if (state === 'listening') return 0.2 + 0.08 * Math.sin(seconds * 2.1)
  // Речь без измерения: слоги (быстрая волна) внутри фраз (медленная)
  return 0.34 + 0.2 * Math.sin(seconds * 7.3) * Math.sin(seconds * 1.9) + 0.1 * Math.sin(seconds * 3.1)
}

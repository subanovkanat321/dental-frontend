/**
 * «Как двигается зуб» (брекеты, 2026-12-17): ход ролика по шагам — чистые формулы без three.js (их проверяют тесты),
 * по ним рисует engine/movementScene.ts. Всё — доли 0…1:
 * - shift — где зуб (доля полного хода MOVE_SHIFT);
 * - reach — докуда рассосалась кость перед корнем (чуть впереди зуба: место освобождается раньше, чем он туда придёт);
 * - fill — докуда позади наросла новая кость (с отставанием от зуба);
 * - braces / force / retainer — видно ли брекет с дугой, стрелку силы, ретейнер; work — «клетки работают»;
 * - pull — связки тянут зуб назад (последний шаг).
 */

/** Ход зуба — доля ширины зуба: заметно глазу, но без «телепорта». */
export const MOVE_SHIFT = 0.8

export interface MovementFrame {
  shift: number
  reach: number
  fill: number
  braces: number
  force: number
  retainer: number
  work: number
  pull: number
}

const clamp = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** Ступеньки: зуб едет понемногу за каждый визит к врачу (n ступенек за шаг). */
export function stairs(k: number, n = 4): number {
  const i = Math.min(n - 1, Math.floor(k * n))
  return (i + smooth(0, 0.6, k * n - i)) / n
}

/** Кадр ролика: шаг (0…4) и доля его перехода k (0…1). */
export function movementAt(step: number, k: number): MovementFrame {
  const lead = 0.14
  switch (step) {
    case 0: return { shift: 0, reach: 0, fill: 0, braces: smooth(0, 0.6, k), force: smooth(0.5, 1, k), retainer: 0, work: 0, pull: 0 }
    case 1: { const shift = 0.3 * k; return { shift, reach: shift + lead * smooth(0, 0.3, k), fill: 0, braces: 1, force: 1, retainer: 0, work: 1, pull: 0 } }
    case 2: { const shift = 0.3 + 0.3 * k; return { shift, reach: shift + lead, fill: 0.45 * smooth(0, 1, k), braces: 1, force: 1, retainer: 0, work: 1, pull: 0 } }
    case 3: {
      const shift = 0.6 + 0.4 * stairs(k)
      return { shift, reach: Math.min(1, shift + lead), fill: 0.45 + (1 - 0.45) * k, braces: 1, force: 1, retainer: 0, work: 1 - smooth(0.85, 1, k), pull: 0 }
    }
    default: {
      // Брекеты сняли — связки тянут назад (зуб чуть съезжает), ретейнер возвращает и держит
      const pull = smooth(0.1, 0.3, k) * (1 - smooth(0.7, 0.95, k))
      const back = 0.12 * smooth(0.12, 0.42, k) * (1 - smooth(0.5, 0.85, k))
      return { shift: 1 - back, reach: 1, fill: 1, braces: 1 - smooth(0, 0.3, k), force: 0, retainer: smooth(0.42, 0.6, k), work: 0, pull }
    }
  }
}

/**
 * Выноски на модели по шагам (порядок — MOVE_CALLOUTS в procedures.ts): давление, кость рассасывается, новая кость,
 * связки, ретейнер. Шаг показывает только то, о чём рассказывает его подпись (2026-12-18, владелец: «не очень понятно»).
 */
export function calloutsAt(step: number): readonly boolean[] {
  switch (step) {
    case 0: return [true, false, false, false, false]
    case 1: return [true, true, false, false, false]
    case 2: return [false, true, true, false, false]
    case 3: return [false, true, true, false, false]
    default: return [false, false, false, true, true]
  }
}

/** Какие пункты легенды цветов (кость, рассасывается, новая кость, связки) подсвечены на шаге — что сейчас происходит. */
export function keyAt(step: number): readonly number[] {
  return [[0], [1], [2], [1, 2], [3]][Math.max(0, Math.min(4, step))]!
}

/**
 * Пошаговый ролик: шаг i «въезжает» за durations[i] секунд (k — доля 0…1), потом стоит hold секунд, и в режиме
 * автопоказа идёт следующий. «Назад/Дальше» — к шагу и стоп автопоказа (шаг играет свой переход и ждёт),
 * «Повторить» — с первого шага с автопоказом. Время — секунды движка. Без three.js: проверяют тесты.
 */
export interface Player {
  start(time: number): void
  go(step: number, time: number): void
  /** Текущий шаг и доля его перехода (сглаженная). */
  update(time: number): { step: number; k: number }
  readonly count: number
}

export function createPlayer(durations: readonly number[], hold = 1.6): Player {
  let step = 0
  let since = 0
  let auto = true
  const last = durations.length - 1
  const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
  return {
    count: durations.length,
    start(time) { step = 0; since = time; auto = true },
    go(next, time) { step = Math.max(0, Math.min(last, next)); since = time; auto = false },
    update(time) {
      // Автопоказ: шаг доиграл и постоял — следующий (догоняем, если кадры шли редко)
      while (auto && step < last && time - since >= durations[step]! + hold) {
        since += durations[step]! + hold
        step++
      }
      const d = durations[step]!
      return { step, k: d > 0 ? ease((time - since) / d) : 1 }
    },
  }
}

/** Видимость и ход элемента, появляющегося на шаге intro: 0 — ещё нет, 0…1 — въезжает, 1 — на месте. */
export function progressOf(intro: number, step: number, k: number): number {
  if (intro < 0 || step < intro) return 0
  return step > intro ? 1 : k
}

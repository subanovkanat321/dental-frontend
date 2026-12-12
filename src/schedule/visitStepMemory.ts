export type StepKey = 'anamnesis' | 'exam' | 'teeth' | 'services' | 'summary'

/** Последний открытый шаг записи — пока открыта вкладка */
export const lastStep = new Map<number, StepKey>()

/** Тесты: каждый начинает с «Анамнеза» */
export function forgetVisitSteps() {
  lastStep.clear()
}

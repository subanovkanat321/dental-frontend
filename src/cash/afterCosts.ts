import { somText } from '../lib/time'

/**
 * Расшифровка условия «Процент от выручки после расходов» (V332 бэкенда): «Выручка 100 000 − техник и расходы
 * 20 000 − материалы 5 000 = 75 000 × 40% = 30 000 сом». Все числа — от сервера (percentBaseSom тоже): здесь только
 * текст. Одна строка и в «Касса → Зарплата», и в «Мой заработок» врача.
 */
export function afterCostsLine(p: { revenueSom: number; expensesSom: number; materialsSom: number; percentBaseSom: number; percent?: number }): string {
  const percent = Number(p.percent ?? 0)
  const earned = Math.round(p.percentBaseSom * percent / 100)
  return `Выручка ${somText(p.revenueSom)} − техник и расходы ${somText(p.expensesSom)} − материалы ${somText(p.materialsSom)}`
    + ` = ${somText(p.percentBaseSom)} × ${String(percent).replace('.', ',')}% = ${somText(earned)}`
}

/** Подсказка-пример под вариантом в условиях врача. */
export const AFTER_COSTS_HINT = 'Процент — от выручки минус техник, лаборатория, его статьи в «Расходах» и материалы со склада на его приёмы. '
  + 'Пример: выручка 100 000 − техник 20 000 − материалы 5 000 = 75 000 × 40% = 30 000. Из «К выплате» потом ничего не вычитается.'

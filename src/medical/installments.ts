/** Помощники графика платежей (V349): даты и деление суммы плана. */

/** '2026-12-03' → «03.12.2026». */
export const dayText = (date: string) => date.split('-').reverse().join('.')

/** Тот же день через n месяцев; в коротком месяце — последний день (31 янв + 1 мес. → 28 фев). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const target = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d, last))
  return target.toISOString().slice(0, 10)
}

/**
 * Разделить сумму плана на n платежей раз в месяц с даты first: поровну, округление до 100 сом, остаток — в первом платеже
 * (сумма графика всегда ровно сумма плана — её проверяет сервер).
 */
export function splitPlan(total: number, n: number, first: string): Row[] {
  const count = Math.max(1, Math.min(36, n))
  const part = count === 1 ? total : Math.floor(total / count / 100) * 100
  return Array.from({ length: count }, (_, i) => ({
    dueOn: addMonths(first, i),
    amount: String(i === 0 ? total - part * (count - 1) : part),
  }))
}

/** Строка формы графика: дата и сумма текстом (поле ввода). */
export type Row = { dueOn: string; amount: string }


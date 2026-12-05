import type { Schemas } from '../api/client'
import { somText } from '../lib/time'

/**
 * Подсказка под итогом «Расходов» для выбранного врача с арендой кресла: аренда — не расход (в итог и бублик не
 * входит). В обычной клинике она вычитается из выплаты врачу; в клинике «врачи работают независимо» — уже в его
 * «Чистыми за месяц» и «Зарплате». Пусто — аренды нет.
 */
export function rentHint(r: Schemas['SalaryControllerSalaryRow'] | undefined, independent: boolean): string | null {
  if (!r) return null
  const p = Number(r.rentPercent ?? 0)
  const rent = r.rentFixedSom
    ? `${somText(r.rentFixedSom)}${r.rentDay ? ` (${r.rentDay}-го числа)` : ' в месяц'}`
    : p ? `${String(p).replace('.', ',')}% от выручки` : null
  if (!rent) return null
  return independent
    ? `Аренда кресла ${rent} — уже учтена в «Чистыми за месяц» и «Зарплате», сюда вносить не нужно`
    : `Аренда кресла ${rent} — не расход: вычитается из выплаты врачу в «Зарплате»`
}

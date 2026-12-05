import type { Schemas } from '../api/client'
import { somText } from '../lib/time'

/**
 * Подсказка под итогом «Расходов» для выбранного врача с арендой кресла: аренда — не расход (в итог и бублик не
 * входит). В обычной клинике она вычитается из выплаты врачу; в клинике «врачи работают независимо» — уже в его
 * «Чистыми за месяц» и «Зарплате». Пусто — аренды нет.
 */
export function rentHint(r: Schemas['SalaryControllerSalaryRow'] | undefined, independent: boolean, own = false): string | null {
  if (!r) return null
  const p = Number(r.rentPercent ?? 0)
  const rent = r.rentFixedSom
    ? `${somText(r.rentFixedSom)}${r.rentDay ? ` (${r.rentDay}-го числа)` : ' в месяц'}`
    : p ? `${String(p).replace('.', ',')}% от выручки` : null
  if (!rent) return null
  // Врач в независимой клинике «Зарплату» в меню не видит — ведём туда, где он её видит: «Мой заработок»
  if (independent && own) return `Аренда кресла ${rent} — не расход, сюда её вносить не нужно: её вы отдаёте клинике («Мой заработок → Что платить клинике»), из «Чистыми за месяц» она вычитается${r.rentDay ? ` с ${r.rentDay}-го числа` : ''}`
  return independent
    ? `Аренда кресла ${rent} — не расход, сюда её вносить не нужно: врач отдаёт её клинике (отметка — «Зарплата» → «Получено от врача»), из его «Чистыми за месяц» она уже вычитается`
    : `Аренда кресла ${rent} — не расход: вычитается из выплаты врачу в «Зарплате»`
}

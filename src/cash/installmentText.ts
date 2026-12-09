import type { Schemas } from '../api/client'
import { dayMonth } from '../lib/debt'
import { somText } from '../lib/time'

type Due = Schemas['InstallmentDuesDue']

/**
 * Вежливый текст в WhatsApp о платеже по графику рассрочки: только сумма и дата — без услуг и диагнозов
 * (как напоминание бота накануне, V393 бэкенда).
 */
export function installmentText(row: Pick<Due, 'fullName' | 'amountSom' | 'dueOn' | 'overdue'>, clinic?: string): string {
  const hello = row.fullName?.trim() ? `Здравствуйте, ${row.fullName.trim()}!` : 'Здравствуйте!'
  const who = clinic ? ` Это ${clinic}.` : ''
  const when = row.overdue ? `был ${dayMonth(row.dueOn)}` : `— ${dayMonth(row.dueOn)}`
  return `${hello}${who} Напоминаем о платеже по графику оплаты: ${somText(row.amountSom)}, срок ${when}.\n\n`
    + 'Если уже оплатили — спасибо, просто не обращайте внимания 🙏'
}

/** «просрочен 5 дн.», «сегодня», «завтра», «через 3 дн.» — серая подпись срока. */
export function dueWhen(row: Pick<Due, 'overdue' | 'daysLate' | 'daysLeft'>): string {
  if (row.overdue) return `просрочен ${row.daysLate} дн.`
  if (row.daysLeft === 0) return 'сегодня'
  if (row.daysLeft === 1) return 'завтра'
  return `через ${row.daysLeft} дн.`
}

/** Подарочный сертификат — аванс получателя (V243) с комментарием «Подарочный сертификат от …». */

/** Начало комментария аванса-подарка: по нему история аванса узнаёт сертификат и даёт распечатать его снова. */
export const GIFT_PREFIX = 'Подарочный сертификат'

/** «Подарочный сертификат от Азамата» → «Азамата»; без «от» — пусто. */
export function giftFrom(comment?: string | null): string | null {
  if (!comment?.startsWith(GIFT_PREFIX)) return null
  return comment.slice(GIFT_PREFIX.length).replace(/^\s*от\s+/, '').trim()
}

/**
 * Лист сертификата. code и until — у сертификата «на предъявителя» (V465, «Касса» → «Сертификаты»): код с листа вводят
 * при погашении; у аванса-подарка (первый этап) их нет. free — подарок самой клиники: сумма вычитается из счёта.
 */
export type Gift = { amountSom: number; to: string; from: string; date: string; code?: string; until?: string; free?: boolean }

/** «KM7P4XQA» → «KM7P-4XQA»: на листе и в списке — двумя четвёрками, читать вслух легче. */
export function codeText(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code
}

/** '2027-12-17' → «17.12.2027». */
export function dateText(date: string): string {
  const [y, m, d] = date.split('-')
  return `${d}.${m}.${y}`
}

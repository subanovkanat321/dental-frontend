/** Подарочный сертификат — аванс получателя (V243) с комментарием «Подарочный сертификат от …». */

/** Начало комментария аванса-подарка: по нему история аванса узнаёт сертификат и даёт распечатать его снова. */
export const GIFT_PREFIX = 'Подарочный сертификат'

/** «Подарочный сертификат от Азамата» → «Азамата»; без «от» — пусто. */
export function giftFrom(comment?: string | null): string | null {
  if (!comment?.startsWith(GIFT_PREFIX)) return null
  return comment.slice(GIFT_PREFIX.length).replace(/^\s*от\s+/, '').trim()
}

export type Gift = { amountSom: number; to: string; from: string; date: string }

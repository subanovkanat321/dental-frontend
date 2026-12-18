import type { Schemas } from '../api/client'

export type Category = NonNullable<Schemas['ClinicDocumentsDocument']['category']>

export const MAX_DOCUMENTS = 100

/** Разделы: порядок — как в списке; подсказка — что сюда класть. */
export const DOCUMENT_CATEGORIES: readonly { key: Category; label: string; hint: string }[] = [
  { key: 'LICENSE', label: 'Лицензии и разрешения', hint: 'Лицензия Минздрава, регистрация' },
  { key: 'WASTE', label: 'Вывоз медицинских отходов', hint: 'Договор с организацией, акты вывоза' },
  { key: 'SANITARY', label: 'Санитарные документы', hint: 'СЭС, дезинфекция, стерилизация' },
  { key: 'FIRE', label: 'Пожарная безопасность', hint: 'Акты, инструкции, договор обслуживания' },
  { key: 'EQUIPMENT', label: 'Оборудование', hint: 'Сертификаты, поверка, обслуживание' },
  { key: 'CONTRACT', label: 'Договоры с организациями', hint: 'Аренда, лаборатория, поставщики' },
  { key: 'OTHER', label: 'Другое', hint: 'Всё остальное' },
]

const DAY = 86_400_000

/** Срок: «истёк», «истекает через N дн.» (за 30 дней) или null. Сравнение по датам, без часов. */
export function expiry(validUntil: string | null | undefined, now = new Date()): { text: string; late: boolean } | null {
  if (!validUntil) return null
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const [y, m, d] = validUntil.split('-').map(Number)
  const left = Math.round((Date.UTC(y!, m! - 1, d!) - today) / DAY)
  if (left < 0) return { text: 'Срок истёк', late: true }
  if (left <= 30) return { text: left === 0 ? 'Срок истекает сегодня' : `Истекает через ${left} дн.`, late: true }
  return null
}

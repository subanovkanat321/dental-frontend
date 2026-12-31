import type { Schemas } from '../api/client'

export type CatalogPromo = Schemas['PromoCodesCatalogPromo']

/**
 * Строка акции клиники в каталоге (V283 бэкенда): «Для новых пациентов · до 31.12 · промокод OSMOTR». Заголовок — отдельно,
 * крупнее. Цену «от» акция не меняет — это только текст; срок — последний день по Бишкеку (истёкшие сервер не присылает).
 */
export function promoDetails(p: CatalogPromo, lang: 'ru' | 'ky' | 'en'): string {
  const until = p.validUntil ? p.validUntil.split('-').reverse().slice(0, 2).join('.') : null
  return [
    p.terms,
    until && (lang === 'ky' ? `${until} чейин` : lang === 'en' ? `until ${until}` : `до ${until}`),
    lang === 'ky' ? `промокод: ${p.code}` : lang === 'en' ? `promo code ${p.code}` : `промокод ${p.code}`,
  ].filter(Boolean).join(' · ')
}

/**
 * Ссылка на страницу клиники с промокодом: бот подставит его сам. Только латиница и цифры (ссылка Telegram не пропускает
 * кириллицу) — иначе страница клиники без кода: пациент назовёт его при записи.
 */
export const promoPageUrl = (pageUrl: string, p: CatalogPromo) =>
  /^[A-Za-z0-9]{3,20}$/.test(p.code) ? `${pageUrl}${pageUrl.includes('?') ? '&' : '?'}promo=${p.code}` : pageUrl

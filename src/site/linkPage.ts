import { KY_MONTHS } from '../patient/linkTexts'

/**
 * Общее у страниц «по ссылке без входа» для партнёров клиники — заказ поставщику (/o) и наряд лаборатории (/l): свой
 * маленький словарь ru/ky (словарь Mini App им не нужен) и даты словами по Бишкеку.
 */
export type LinkLang = 'ru' | 'ky'

/** Переводчик по словарю страницы: t('order', { n: 12 }) → «Заказ № 12». */
export function translator<K extends string>(texts: Record<LinkLang, Record<K, string>>, lang: LinkLang) {
  return (key: K, vars: Record<string, string | number> = {}) =>
    Object.entries(vars).reduce<string>((text, [k, v]) => text.split(`{${k}}`).join(String(v)), texts[lang][key])
}

/** Фраза кончается сокращённым именем — «Делает: Нурлан Т..»: второй точки не нужно. */
export const tidy = <K extends string>(tr: (key: K, vars?: Record<string, string | number>) => string) =>
  (key: K, vars?: Record<string, string | number>) => tr(key, vars).replace(/([А-ЯЁӨҮҢA-Z])\.\.(?=\s|$)/g, '$1.')

/** «6 декабря» / «6-декабрь» — день (YYYY-MM-DD). */
export function linkDayText(lang: LinkLang, date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  if (lang === 'ky') return `${d.getUTCDate()}-${KY_MONTHS[d.getUTCMonth()]}`
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(d)
}

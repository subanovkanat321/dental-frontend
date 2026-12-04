type Lang = 'ru' | 'ky'

const MONTHS: Record<Lang, string[]> = {
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  ky: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
}

/** «12 ноября 2026» по дате ГГГГ-ММ-ДД (день приёма по Бишкеку — сервер уже посчитал). */
export function reviewDate(iso: string, lang: Lang | 'en' = 'ru'): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (lang === 'en') return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)))
  return lang === 'ky' ? `${y}-ж. ${d}-${MONTHS.ky[(m ?? 1) - 1]}` : `${d} ${MONTHS.ru[(m ?? 1) - 1]} ${y}`
}

/** «4,7» — средняя по-русски, с запятой. */
export const averageText = (average: number) => average.toFixed(1).replace('.', ',')


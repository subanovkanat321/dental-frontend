/** Помощники страницы врача (DoctorSite): подпись цены услуги и ссылка записи с параметром. */
const som = (n: number) => new Intl.NumberFormat('ru-RU').format(n)

/** Цена услуги: 0 — «бесплатно», нет цены — «по консультации» (как подпись, не пустое место справа). */
export function servicePrice(priceSom: number | null | undefined, t: { from: (n: string) => string; free: string; noPrice: string }): { text: string; none: boolean } {
  if (priceSom == null) return { text: t.noPrice, none: true }
  return { text: priceSom === 0 ? t.free : t.from(som(priceSom)), none: false }
}

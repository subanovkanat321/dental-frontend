const FROM_BACK = [8, 7, 6, 5, 4, 3, 2, 1]
const right = (quadrant: number) => FROM_BACK.map((n) => quadrant * 10 + n)
const left = (quadrant: number) => right(quadrant).reverse()

/** Четверти как на карте зубов — глядя на пациента: по восемь в ряд, чтобы на телефоне попасть пальцем. */
export const UPPER_RIGHT = right(1), UPPER_LEFT = left(2), LOWER_RIGHT = right(4), LOWER_LEFT = left(3)

const ORDER = [...UPPER_RIGHT, ...UPPER_LEFT, ...LOWER_RIGHT, ...LOWER_LEFT]

/** Номера зубов из текста «36, 37»; своё («вся челюсть») — пусто. */
export const teethOf = (text: string): number[] => (text.match(/\d+/g) ?? []).map(Number).filter((n) => ORDER.includes(n))

/** Нажали зуб: добавить или убрать; порядок — как на схеме, повторов нет. */
export function toggleTooth(text: string, tooth: number): string {
  const was = new Set(teethOf(text))
  if (!was.delete(tooth)) was.add(tooth)
  return ORDER.filter((n) => was.has(n)).join(', ')
}

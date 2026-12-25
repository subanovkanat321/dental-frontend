const rows = (quadrants: number[]) => quadrants.map((q) => [8, 7, 6, 5, 4, 3, 2, 1].map((n) => q * 10 + n))

/** Четверти как на карте зубов — глядя на пациента: по восемь в ряд, чтобы на телефоне попасть пальцем. */
export const [UPPER_RIGHT, UPPER_LEFT, LOWER_RIGHT, LOWER_LEFT] = [rows([1])[0]!, rows([2])[0]!.toReversed(), rows([4])[0]!, rows([3])[0]!.toReversed()]

const ORDER = [...UPPER_RIGHT, ...UPPER_LEFT, ...LOWER_RIGHT, ...LOWER_LEFT]

/** Номера зубов из текста «36, 37»; своё («вся челюсть») — пусто. */
export const teethOf = (text: string): number[] => (text.match(/\d+/g) ?? []).map(Number).filter((n) => ORDER.includes(n))

/** Нажали зуб: добавить или убрать; порядок — как на схеме, повторов нет. */
export function toggleTooth(text: string, tooth: number): string {
  const was = new Set(teethOf(text))
  if (!was.delete(tooth)) was.add(tooth)
  return ORDER.filter((n) => was.has(n)).join(', ')
}

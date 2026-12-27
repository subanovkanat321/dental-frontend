import type { LinkLang } from '../linkPage'

const FROM_BACK = [8, 7, 6, 5, 4, 3, 2, 1]
const right = (quadrant: number) => FROM_BACK.map((n) => quadrant * 10 + n)
const left = (quadrant: number) => right(quadrant).reverse()

export type LabJaw = 'upper' | 'lower'

/** Челюсть — как на карте зубов, глядя на пациента: слева направо 18…11, 21…28. */
const TEETH: Record<LabJaw, number[]> = { upper: [...right(1), ...left(2)], lower: [...right(4), ...left(3)] }
const ORDER = [...TEETH.upper, ...TEETH.lower]

/** Челюсть целиком — словом: шестнадцать номеров никто не читает, и для протеза или капы это одна работа. */
const WHOLE: Record<LinkLang, Record<LabJaw | 'both', string>> = {
  ru: { upper: 'верхняя челюсть', lower: 'нижняя челюсть', both: 'обе челюсти' },
  ky: { upper: 'үстүңкү жаак', lower: 'астыңкы жаак', both: 'эки жаак' },
}
const NAMED: Record<LabJaw, RegExp> = {
  upper: /верхн\S* челюст|(^|[^а-я])верх($|[^а-я])|үстүңкү жаак|обе\S* челюст|эки жаак/i,
  lower: /нижн\S* челюст|(^|[^а-я])низ($|[^а-я])|астыңкы жаак|обе\S* челюст|эки жаак/i,
}

/** Какие челюсти названы целиком: «верхняя челюсть», «верх и низ», «обе». */
export const wholeJaws = (text: string): LabJaw[] => (['upper', 'lower'] as const).filter((j) => NAMED[j].test(text))

/** Номера зубов из текста «36, 37». */
export const teethOf = (text: string): number[] => (text.match(/\d+/g) ?? []).map(Number).filter((n) => ORDER.includes(n))

/** Что закрасить на схеме: номера и челюсти, названные словом. */
export function shownTeeth(text: string): number[] {
  const set = new Set([...teethOf(text), ...wholeJaws(text).flatMap((j) => TEETH[j])])
  return ORDER.filter((n) => set.has(n))
}

/** Какие челюсти показать: только те, где есть работа. */
export const jawsOf = (teeth: readonly number[]): LabJaw[] => (['upper', 'lower'] as const).filter((j) => teeth.some((n) => TEETH[j].includes(n)))

/** Отметили на схеме зубы (или сняли) — текст для наряда; порядок — как на схеме, повторов нет. */
export function pickTeeth(lang: LinkLang, text: string, teeth: readonly number[], add: boolean): string {
  const set = new Set(shownTeeth(text))
  for (const n of teeth) if (add) set.add(n); else set.delete(n)
  const full = (j: LabJaw) => TEETH[j].every((n) => set.has(n))
  if (full('upper') && full('lower')) return WHOLE[lang].both
  return (['upper', 'lower'] as const).map((j) => full(j) ? WHOLE[lang][j] : TEETH[j].filter((n) => set.has(n)).join(', ')).filter(Boolean).join(', ')
}

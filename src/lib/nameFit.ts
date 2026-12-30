/**
 * Имя врача на кнопке главного экрана телефона (layout/DoctorFilter.tsx) — одной строкой, размером как у «Сегодня» рядом
 * (владелец, 2026-12-29: «имя врача некрасиво» — было крупно и в две строки). Ширину считаем в «em» жирного шрифта заголовков.
 */

/** «ш», «ж», «м» и заглавные шире других букв. */
const wordEm = (word: string) => [...word].reduce((sum, c) => sum + (/[жшщюыфм]/i.test(c) ? 0.88 : 0.61) + (c === c.toLowerCase() ? 0 : 0.2), 0)
const SPACE = 0.27

/** Ширина строки в «em». */
export const nameEm = (name: string) => name.trim().split(/\s+/).map(wordEm).reduce((sum, w) => sum + w + SPACE, -SPACE)

/** Столько входит рядом с кружком и кнопками на телефоне 390px буквами 16px. */
const FITS = 8.3

/** «Асель Ким» — целиком; длинное — фамилия с инициалом: «Директоров Эрлан» → «Директоров Э.». */
export function oneLineName(name: string): string {
  const words = name.trim().split(/\s+/)
  return words.length < 2 || nameEm(name) <= FITS ? name.trim() : `${words[0]} ${words[1]!.charAt(0)}.`
}

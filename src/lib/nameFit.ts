/**
 * Насколько крупно можно написать имя в узком месте (главный экран телефона, layout/DoctorFilter.tsx). Размер букв считает
 * CSS: место делит на ширину имени, а ширину — в «em» жирного шрифта заголовков — даём ему мы, с небольшим запасом.
 */

/** «ш», «ж», «м» и заглавные шире других букв. */
const wordEm = (word: string) => [...word].reduce((sum, c) => sum + (/[жшщюыфм]/i.test(c) ? 0.88 : 0.61) + (c === c.toLowerCase() ? 0 : 0.2), 0)
const SPACE = 0.27

/** `word` — самое длинное слово (крупнее нельзя: порвётся посередине), `two` — имя целиком в две строки при лучшем переносе. */
export function nameFit(name: string): { word: number; two: number } {
  const words = name.trim().replace(/-/g, '- ').split(/\s+/).map(wordEm)
  const line = (part: number[]) => part.reduce((sum, w) => sum + w + SPACE, -SPACE)
  const breaks = words.length > 1 ? words.slice(1).map((_, i) => Math.max(line(words.slice(0, i + 1)), line(words.slice(i + 1)))) : words
  return { word: Math.max(...words), two: Math.min(...breaks) }
}

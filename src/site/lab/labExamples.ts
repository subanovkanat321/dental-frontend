import type { LabPrice, LabSiteData } from '../../lib/labSite'
import type { LinkLang } from '../linkPage'

/** Пример работы: картинка в public/about/works (tools/lab-works) и слово, по которому работу узнаём в прайсе (ru или ky). */
const EXAMPLES: readonly { file: string; works: RegExp; ru: string; ky: string }[] = [
  { file: 'korona', works: /коронк(?!.*имплант)/i, ru: 'Коронка', ky: 'Коронка' },
  { file: 'vinir', works: /винир/i, ru: 'Виниры', ky: 'Винирлер' },
  { file: 'most', works: /мост|көпүрө/i, ru: 'Мост из трёх зубов', ky: 'Үч тиштик көпүрө' },
  { file: 'metal', works: /металл/i, ru: 'Металлокерамика: каркас, опак и готовая коронка', ky: 'Металл-керамика: каркас, опак жана даяр коронка' },
  { file: 'implant', works: /имплант/i, ru: 'Коронка на импланте', ky: 'Имплантка коронка' },
  { file: 'byugel', works: /бюгел/i, ru: 'Бюгельный протез', ky: 'Бюгель протез' },
  { file: 'protez', works: /полный|толук|съ[её]мный протез/i, ru: 'Полный съёмный протез', ky: 'Толук алынма протез' },
  { file: 'kapa', works: /кап[аы]|каппа|элайнер/i, ru: 'Капа', ky: 'Капа' },
]

/** Меньше трёх картинок — не раздел, а обрывок. */
const FEW = 3

/**
 * Своих фото у лаборатории нет — показываем примеры работ, наши 3D-модели (владелец, 31.12.2026: «добавь дефолтные картинки, пока лаб
 * не загрузит свои»). Только то, что она делает: по её прайсу. Прайса нет — все.
 */
export function labExamples(prices: readonly LabPrice[], lang: LinkLang): LabSiteData['photos'] {
  const own = EXAMPLES.filter((e) => prices.length === 0 || prices.some((p) => e.works.test(p.name)))
  return own.length < FEW ? [] : own.map((e, i) => ({ id: i + 1, url: `/about/works/${e.file}.webp`, caption: e[lang] }))
}

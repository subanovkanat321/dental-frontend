import { translator, type LinkLang } from '../linkPage'
import type { AskAnswer } from './labAsk'
import { doText } from './labAskDoTexts'
import { askText } from './labAskTexts'
import { closest } from './labAskWords'
import { asWritten, fireMinutes, needed, shortNumber, toolText, type Recipe, type RecipeKind } from './labToolTexts'

/** «Сколько воды на 150 грамм гипса», «сколько металла на 2,5 г воска», «программа для глазури»: считаем по цифрам, которые лаборатория вписала с упаковки. */

const TEXTS = {
  ru: {
    MIX: '{name}: на {g} г порошка — {out} мл жидкости ({per}).', METAL: '{name}: на {g} г воска — {out} г металла ({per}).', bare: '{name} — {per}.', howMany_MIX: ' Скажите, сколько граммов порошка, — посчитаю.', howMany_METAL: ' Скажите, сколько граммов воска, — посчитаю.',
    FIRE: '{name}: от {start}°{dry}, нагрев {rate}° в минуту до {end}°{hold}{vac}. Всего примерно {n} мин.', dry: ', сушка {n} мин', hold: ', держать {n} мин', vac: ', с вакуумом',
    none_MIX: 'Пропорций в «Инструментах» ещё нет. Впишите цифры с упаковки один раз — дальше посчитаю сам.', none_METAL: 'Сплавов в «Инструментах» ещё нет. Впишите цифру с упаковки один раз — дальше посчитаю сам.', none_FIRE: 'Программ печи в «Инструментах» ещё нет. Впишите их один раз — и я буду подсказывать.',
  },
  ky: {
    MIX: '{name}: {g} г порошокко — {out} мл суюктук ({per}).', METAL: '{name}: {g} г момго — {out} г металл ({per}).', bare: '{name} — {per}.', howMany_MIX: ' Порошок канча грамм экенин айтыңыз — эсептейм.', howMany_METAL: ' Мом канча грамм экенин айтыңыз — эсептейм.',
    FIRE: '{name}: {start}° баштап{dry}, мүнөтүнө {rate}° ысытып, {end}° чейин{hold}{vac}. Баары болжол менен {n} мүнөт.', dry: ', кургатуу {n} мүн', hold: ', кармоо {n} мүн', vac: ', вакуум менен',
    none_MIX: '«Куралдарда» азырынча катыштар жок. Таңгактагы сандарды бир жолу жазыңыз — андан ары өзүм эсептейм.', none_METAL: '«Куралдарда» азырынча эритмелер жок. Таңгактагы санды бир жолу жазыңыз — андан ары өзүм эсептейм.', none_FIRE: '«Куралдарда» азырынча меш программалары жок. Бир жолу жазыңыз — айтып турам.',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const RECIPES = '/web/l/recipes'

const KIND: readonly [RegExp, RecipeKind][] = [
  [/ (?:программ[а-яөүң]*|режим[а-яөүң]*|температур[а-яөүң]*) (?:.* )?(?:печ[а-я]*|обжиг[а-я]*|спекани[а-я]*|глазур[а-я]*|керамик[а-я]*|циркони[а-я]*|меш[а-яөүң]*)| (?:печ[ьи]|печк[а-я]*|обжиг[а-я]*|спекани[а-я]*|меш[а-яөүң]*) .*(?:программ|режим|температур|градус)| (?:как|при какой|на какой|какая|какой|канча) .*(?:обжиг|спека|градус|температур|күйгүз)/, 'FIRE'],
  [/ (?:сколько|канча) (?:нужно |надо |взять |плавить |керек )?(?:металл[а-яөүң]*|сплав[а-яөүң]*|эритме[а-яөүң]*)| (?:посчита|рассчита|расч[её]т|эсепте)[а-яөүң]* .*(?:металл|сплав|воск|эритме)| (?:металл|сплав)[а-яөүң]* .*(?:посчита|рассчита|эсепте|(?:на|по) .*воск)| грамм[а-я]* воска | (?:г|гр) воска | мом[а-яөүң]* .*(?:канча|металл)/, 'METAL'],
  [/ пропорци| соотношени| катыш[а-яөүң]* | (?:сколько|канча) (?:нужно |надо |лить |налить |взять |добавить |керек )?(?:воды|жидкости|порошка|мономера|суу|суюктук|порошок)| (?:развести|замешать|разводить|замешивать|мешать) .*(?:гипс|паковк|массу|пластмасс)| (?:гипс|паковк|пластмасс)[а-я]* .*(?:развести|замешать|разводить|замешивать|вод[ыау] )/, 'MIX'],
]
/** «200 г», «2,5 грамма», «1 кг» — в граммах. */
export function gramsIn(text: string): number | undefined {
  const m = / (\d{1,5}(?:[.,]\d{1,2})?) ?(кг|кило[а-я]*|г|гр|грамм[а-яөүң]*)(?= |\.)/.exec(text)
  return m ? Number(m[1]!.replace(',', '.')) * (m[2]!.startsWith('к') ? 1000 : 1) : undefined
}

export function recipe(text: string, lang: LinkLang, extra: Readonly<Record<string, unknown>> | undefined): AskAnswer | undefined {
  const kind = KIND.find(([re]) => re.test(text))?.[1]
  if (!kind) return undefined
  const t = translator<keyof typeof TEXTS.ru>(TEXTS, lang)
  const tool = toolText(lang)
  const base = { link: { href: '#/tools', label: tool('title') }, need: [RECIPES] }
  const data = extra?.[RECIPES] as { recipes: Recipe[] } | null | undefined
  if (!data) return { ...base, say: doText(lang)('looking') }
  const list = data.recipes.filter((r) => r.kind === kind)
  if (!list.length) return { ...base, say: t(`none_${kind}`) }
  const near = closest(text, list, (r) => r.name)
  const shown = (near.length ? near : list).slice(0, 3)
  if (kind === 'FIRE') return { ...base, say: shown.map((r) => t('FIRE', { name: r.name, start: r.startC ?? 0, rate: asWritten(r.rateC), end: r.endC ?? 0, dry: r.dryMin ? t('dry', { n: asWritten(r.dryMin) }) : '', hold: r.holdMin ? t('hold', { n: asWritten(r.holdMin) }) : '', vac: r.vacuum ? t('vac') : '', n: fireMinutes(r) })).join(' ') }
  const g = gramsIn(text)
  const per = (r: Recipe) => [tool(`per_${kind}`, { n: asWritten(r.ratio) }), r.spareG && tool('plus', { n: asWritten(r.spareG) })].filter(Boolean).join(' ')
  if (!g) return { ...base, report: text.trim(), say: shown.map((r) => t('bare', { name: r.name, per: per(r) })).join(' ') + t(`howMany_${kind}`) }
  return { ...base, report: text.replace(/ (?:на )?\d{1,5}(?:[.,]\d{1,2})? ?(?:кг|кило[а-я]*|г|гр|грамм[а-яөүң]*)(?= )/, '').trim(), say: shown.map((r) => t(kind, { name: r.name, g: shortNumber(g), out: shortNumber(needed(r, g)), per: per(r) })).join(' ') }
}

/** Прежний короткий ответ: «Посчитаю в «Инструментах»» — когда спросили про калькулятор вообще. */
export const toTools = (lang: LinkLang): AskAnswer => ({ say: askText(lang)('inTools'), link: { href: '#/tools', label: toolText(lang)('title') } })

import type { AskAnswer, AskWorld } from './labAsk'
import { askText } from './labAskTexts'
import { making, type Work } from './labData'
import { recipe, toTools } from './labAskRecipe'
import { missing, missingText } from './labMissing'
import { passportText } from './labPassportTexts'
import type { StockItem } from './labStockTexts'
import { toolText } from './labToolTexts'

/**
 * «Альтрон» лаборатории — про инструменты: переделки, «чего не хватает» в заказе, на сколько хватит материала, паспорт работы,
 * калькуляторы и печь. Текст сюда приходит уже ровным (plain): маленькие буквы, пробелы по краям.
 */

const TOOLS = / (?:инструмент[а-я]*|калькулятор[а-я]*|куралдар[а-я]*|рецепт[а-я]*) /
const OPEN = / (?:откро[а-я]*|открыть|перейди|зайди|ач|ачып) /

/** «Калькуляторы», «сколько воды на 150 грамм гипса», «программа печи»: цифры — с упаковки, их вписала сама лаборатория. */
export function calculator(text: string, { lang, extra }: Pick<AskWorld, 'lang' | 'extra'>): AskAnswer | undefined {
  if (TOOLS.test(text) && OPEN.test(text)) return { say: toolText(lang)('title'), go: '#/tools' }
  return recipe(text, lang, extra) ?? (TOOLS.test(text) ? toTools(lang) : undefined)
}

/** Чего нет в своём заказе; у нарядов клиник Tish подробности открываются в самом наряде. */
const gaps = (w: Work) => w.own ? missing(w.own.works, w.own.dueOn, w.own.note) : []

export function workshop(text: string, items: readonly StockItem[], world: AskWorld): AskAnswer | undefined {
  const { lang, works, stock = [], money } = world
  const t = askText(lang)
  const n = Number(/ (?:№|n|номер[а-я]*|заказ[а-я]*|наряд[а-я]*) ?(\d{1,6}) /.exec(text)?.[1] ?? / (\d{1,6}) заказ/.exec(text)?.[1])
  const named = works.filter((w) => w.number === n)

  // «Почему переделывают», «сколько стоили переделки» — счёт в отчётах; «есть переделки?» остаётся списком заказов
  if (/ передел[а-я]* | возврат[а-я]* | возвращают | кайра жас[а-я]* /.test(text) && / почему | из-за чего | причин[а-яыу]* | отчет[а-я]* | статистик[а-я]* | (об)?ошл[иа]сь | стоил[иа] | чь[яе] | кто виноват | эмнеге | эмне үчүн | себеби /.test(text)) {
    const now = works.filter((w) => making(w) && w.rework)
    return { say: `${now.length ? t('rework', { n: now.length }) : t('reworkNone')} ${t(money ? 'whyRework' : 'whyReworkIn')}`, works: now, link: money ? { href: '#/reports', label: t('toReports') } : undefined }
  }

  // «На сколько хватит дисков», «надолго ли хватит циркония» — по норме прайса
  if (/ (на ?сколько|надолго|канчага|канча жумушка) /.test(text) && / хват[а-я]* | жет[а-яөү]* /.test(text)) {
    const link = { href: '#/stock', label: t('toStock') }
    const known = (items.length ? items : stock).filter((i) => i.enough != null).sort((a, b) => a.enough! - b.enough!)
    return { say: known.length ? t('enough', { list: known.slice(0, 5).map((i) => `${i.name} — ${i.enough}`).join(', ') }) : t('enoughNone'), link }
  }

  if (/ паспорт[а-я]* | гарант[а-я]* | кепилди[а-я]* /.test(text)) {
    const one = named.length === 1 ? named[0]! : undefined
    return { say: t('passport', { name: passportText(lang)('passport') }), works: named, link: one && { href: one.href, label: t('toForm2') } }
  }

  // «Чего не хватает в заказе 5», «в каких заказах чего-то не хватает»; «чего не хватает на складе» — это склад
  if (/ (чего|что|чего-то|эмне|эмнеси) (.* )?(не ?хватает|недостает|жетишпе[а-я]*) /.test(text) && !items.length && !/ склад| материал| кампа/.test(text)) {
    const about = (w: Work) => gaps(w).map((g) => missingText(lang)(g.gap)).join(', ')
    if (named.length === 1) return { say: about(named[0]!) ? t('gaps', { n, list: about(named[0]!) }) : t(named[0]!.own ? 'gapsNone' : 'gapsIn', { n }), works: named }
    const found = works.filter((w) => making(w) && gaps(w).length > 0)
    return { say: found.length ? t('gapsAll', { list: found.slice(0, 5).map((w) => `№ ${w.number} — ${about(w)}`).join('; ') }) : t('gapsAllNone'), works: found }
  }
  return calculator(text, world)
}

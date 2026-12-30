import { translator, type LinkLang } from '../linkPage'
import { lookOf, type TeethWork, type WorkLook } from './labTeethModel'

export type Gap = 'teeth' | 'shade' | 'implant' | 'due'
export type Missing = { gap: Gap; works: string[] }

const TEXTS = {
  ru: {
    title: 'Чего не хватает', hint: 'Лучше уточнить до начала: из-за этого чаще всего и переделывают.', ask: 'Спросить у клиники',
    teeth: 'зубы', shade: 'цвет', implant: 'система и размер импланта', due: 'срок',
    // В сообщении — «уточните, пожалуйста: …»
    askTeeth: 'какие зубы', askShade: 'цвет', askImplant: 'систему и размер импланта', askDue: 'к какому сроку нужна работа',
    message: 'Здравствуйте! По заказу № {n} уточните, пожалуйста: {list}.',
  },
  ky: {
    title: 'Эмне жетишпейт', hint: 'Баштаганга чейин тактап алган жакшы: көбүнчө ушундан улам кайра жасалат.', ask: 'Клиникадан суроо',
    teeth: 'тиштер', shade: 'түсү', implant: 'импланттын системасы жана өлчөмү', due: 'мөөнөтү',
    askTeeth: 'кайсы тиштер', askShade: 'түсү', askImplant: 'импланттын системасы жана өлчөмү', askDue: 'жумуш качанга керек',
    message: 'Саламатсызбы! № {n} заказ боюнча тактап бериңизчи: {list}.',
  },
} satisfies Record<LinkLang, Record<string, string>>

export const missingText = (lang: LinkLang) => translator<keyof typeof TEXTS.ru>(TEXTS, lang)

const FIXED: WorkLook[] = ['crown', 'bridge', 'veneer', 'inlay', 'implant']
/** Цельнометаллическое цвета не имеет; хирургический шаблон — не зуб. */
const COLOURLESS = /лит(ая|ой|ые)|металлическ|штамп|шаблон|культев/i
/** Система или размер названы: «Osstem», «4,0». */
const SYSTEM = /[a-z]{3,}|\d[.,]\d/i

/**
 * Что спросить у клиники до начала: чего нет в самом заказе. Оттиск и скан не проверяем — их чаще привозят, а не присылают.
 * extra — где ещё могла быть система импланта: комментарий.
 */
export function missing(works: readonly TeethWork[], dueOn?: string | null, extra?: string | null): Missing[] {
  const of = (gap: Gap, lacks: (w: TeethWork, look: WorkLook) => boolean): Missing => ({ gap, works: works.filter((w) => lacks(w, lookOf(w.work))).map((w) => w.work) })
  const out = [
    of('teeth', (w, look) => !w.teeth && FIXED.includes(look) && !/шаблон/i.test(w.work)),
    of('shade', (w, look) => !w.shade && (FIXED.includes(look) || look === 'denture') && !COLOURLESS.test(`${w.work} ${w.material ?? ''}`)),
    of('implant', (w, look) => look === 'implant' && !SYSTEM.test(`${w.work} ${w.material ?? ''} ${extra ?? ''}`)),
  ].filter((m) => m.works.length > 0)
  return works.length > 0 && !dueOn ? [...out, { gap: 'due', works: [] }] : out
}

const ASK = { teeth: 'askTeeth', shade: 'askShade', implant: 'askImplant', due: 'askDue' } as const

/** Вопрос клинике одним сообщением; работ несколько — говорим, о какой. */
export function missingMessage(lang: LinkLang, number: number, list: Missing[], several: boolean): string {
  const t = missingText(lang)
  return t('message', { n: number, list: list.map((m) => several && m.works.length > 0 ? `${t(ASK[m.gap])} (${m.works.join(', ')})` : t(ASK[m.gap])).join('; ') })
}

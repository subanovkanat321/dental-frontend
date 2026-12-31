import type { LinkLang } from '../linkPage'
import type { Own } from './labData'
import { ownText } from './labOwnTexts'
import { sectionsOf } from './labPrice'
import { stageText } from './labStageTexts'

/** Что предложить, пока нет своего прайса. */
const WORKS = { ru: ['Коронка', 'Мост', 'Винир', 'Вкладка', 'Протез', 'Капа'], ky: ['Коронка', 'Көпүрө', 'Винир', 'Вкладка', 'Протез', 'Капа'] }
/** Прайс длиннее — сверху ещё и «Частые»: каждый день лаборатория делает три-четыре работы, а не сорок. */
const LONG = 9
const OFTEN = 4

export type WorkItem = { name: string; som?: number }
type Group = { title?: string; works: WorkItem[] }

/** Работы списком: частые, дальше прайс по разделам; прайса нет — обычные работы и то, что уже записывали. */
export function workGroups(own: Own, lang: LinkLang): Group[] {
  if (own.prices.length === 0) return [{ works: [...new Set([...WORKS[lang], ...own.orders.flatMap((o) => o.works.map((w) => w.work))])].map((name) => ({ name })) }]
  const sections = sectionsOf(own.prices)
  const item = (p: Own['prices'][number]): WorkItem => ({ name: p.name, som: p.priceSom ?? undefined })
  const groups = sections.map((s): Group => ({ title: sections.length > 1 ? s || stageText(lang)('noSection') : undefined, works: own.prices.filter((p) => (p.section ?? '') === s).map(item) }))
  if (own.prices.length < LONG) return groups
  const times = new Map<string, number>()
  for (const w of own.orders.flatMap((o) => o.works)) times.set(w.work.toLowerCase(), (times.get(w.work.toLowerCase()) ?? 0) + 1)
  const often = own.prices.filter((p) => (times.get(p.name.toLowerCase()) ?? 0) > 1).sort((a, b) => times.get(b.name.toLowerCase())! - times.get(a.name.toLowerCase())!).slice(0, OFTEN)
  return often.length > 1 ? [{ title: ownText(lang)('often'), works: often.map(item) }, ...groups.map((g) => ({ ...g, title: g.title ?? ownText(lang)('allWorks') }))] : groups
}

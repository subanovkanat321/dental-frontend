import type { Schemas } from '../../api/client'
import type { LinkLang } from '../linkPage'
import { orthoChain } from './labOrtho'
import type { PriceRow } from './labPrice'
import type { Per } from './labUnits'

export type Stage = PriceRow['stages'][number]
/** Этап в форме: числа — как набраны; key — чтобы правка не прыгала на соседний этап, когда их меняют местами. */
export type StageDraft = { key: number; name: string; kind: Stage['kind']; rate: string; per: Per; together: boolean; techs: { techId: number; rate: string }[] }
export type PriceDraft = { name: string; price: string; per: Per; days: string; section: string; material: string; stages: StageDraft[]; norms: NormDraft[] }
/** Сколько единиц склада уходит и на сколько единиц прайса. */
export type NormDraft = { itemId: number; qty: string; works: string }

/** Больше сервер не примет (LabPrices.MAX_STAGES). */
export const MAX_STAGES = 20

const text = (n?: number) => n == null ? '' : String(n)
const number = (s: string) => s === '' ? undefined : Number(s)

export const stageDraft = (key: number, s: Partial<Stage> & { name: string }, per: Per = 'UNIT'): StageDraft => ({
  key, name: s.name, kind: s.kind ?? 'WORK', rate: text(s.rateSom), per: s.per ?? per, together: s.withPrev ?? false,
  techs: (s.techs ?? []).map((t) => ({ techId: t.techId, rate: text(t.rateSom) })),
})

export const priceDraft = (p: PriceRow): PriceDraft => ({
  name: p.name, price: text(p.priceSom), per: p.per, days: text(p.days), section: p.section ?? '', material: text(p.materialSom), stages: p.stages.map((s, i) => stageDraft(i, s)),
  norms: p.norms.map((n) => ({ itemId: n.itemId, qty: text(n.qty), works: text(n.works) })),
})

export const priceBody = (d: PriceDraft): Schemas['LabPriceViewsDraft'] => ({
  name: d.name.trim(), priceSom: number(d.price), per: d.per, days: number(d.days), section: d.section.trim() || undefined, materialSom: number(d.material),
  stages: d.stages.map((s, i) => s.kind === 'FITTING' ? { name: s.name.trim(), kind: s.kind, per: 'WORK', withPrev: false, techs: [] }
    : { name: s.name.trim(), kind: s.kind, rateSom: number(s.rate), per: s.per, withPrev: i > 0 && s.together, techs: s.techs.map((t) => ({ techId: t.techId, rateSom: number(t.rate) })) }),
  norms: d.norms.map((n) => ({ itemId: n.itemId, qty: Number(n.qty), works: Number(n.works) })),
})

/** Сколько уйдёт техникам за одну единицу работы; null — ставок ещё нет. Свою ставку берём, когда техник на этапе один. */
export function techsCost(stages: StageDraft[]): number | null {
  const rates = stages.filter((s) => s.kind === 'WORK').map((s) => number(s.techs.length === 1 && s.techs[0]!.rate !== '' ? s.techs[0]!.rate : s.rate)).filter((r) => r !== undefined)
  return rates.length > 0 ? rates.reduce((a, b) => a + b, 0) : null
}

/** «Каркас → Примерка → Керамика»; делают одновременно — через «+». */
export const chainText = (stages: readonly Pick<Stage, 'name' | 'withPrev'>[]) => stages.map((s, i) => (i === 0 ? '' : s.withPrev ? ' + ' : ' → ') + s.name).join('')

const FITTING = { ru: 'Примерка', ky: 'Ченөө' }
/** Готовые цепочки: ставки и исполнителей у каждой лаборатории свои — их не подсказываем. null — примерка. */
const CHAINS: Record<LinkLang, { label: string; stages: (string | null)[] }[]> = {
  ru: [
    { label: 'Металлокерамика', stages: ['Модель', 'Каркас', null, 'Керамика', 'Глазурь'] },
    { label: 'Цирконий', stages: ['Моделирование', 'Фрезеровка', 'Синтеризация', 'Окраска и глазурь'] },
    { label: 'Съёмный протез', stages: ['Ложка', 'Прикусные валики', 'Постановка зубов', null, 'Полимеризация', 'Полировка'] },
  ],
  ky: [
    { label: 'Металл-керамика', stages: ['Модель', 'Каркас', null, 'Керамика', 'Глазурь'] },
    { label: 'Цирконий', stages: ['Моделдөө', 'Фрезерлөө', 'Синтеризация', 'Боёо жана глазурь'] },
    { label: 'Алынма протез', stages: ['Кашык', 'Тиштем валиктери', 'Тиштерди коюу', null, 'Полимеризация', 'Жылтыратуу'] },
  ],
}

type Chain = { label: string; stages: Stage[] }

export const readyChains = (lang: LinkLang): Chain[] => CHAINS[lang].map((c) => ({
  label: c.label, stages: c.stages.map((name) => ({ name: name ?? FITTING[lang], kind: name ? 'WORK' : 'FITTING', per: 'UNIT', withPrev: false, techs: [] })),
}))

/** Какие готовые этапы предложить работе: узнали аппарат ортодонта — его, иначе общие. */
export function chainsFor(lang: LinkLang, work: string): Chain[] {
  const ortho = orthoChain(lang, work)
  return ortho ? [ortho] : readyChains(lang)
}

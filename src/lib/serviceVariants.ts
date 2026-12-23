import { plural } from './plural'

/** Услуга прайса — то, что нужно для схлопывания вариантов. */
type Variantable = { id?: number; name?: string | null; priceSom?: number | null; durationMinutes?: number | null; variantOf?: string | null; variant?: string | null }

const SUFFIX = /\s*\(\s*\d+\s*\)\s*$/

/** «Лечение каналов (3)», «Лечение каналов( 3)» → «Лечение каналов»; без числа в скобках — null. */
function baseName(name: string | null | undefined): string | null {
  const n = (name ?? '').trim()
  return SUFFIX.test(n) ? n.replace(SUFFIX, '').trim() : null
}

/** Общее название: заданное руководителем («Варианты», V542) или угаданное по числу в скобках. */
const baseOf = (s: Variantable) => s.variantOf ?? baseName(s.name)

const key = (base: string) => base.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ')
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Пациенту — одна строка вместо «Лечение каналов (1)…(4)»: сколько каналов, он знать не может, это скажет врач после осмотра и
 * снимка. Услуги, названия которых отличаются только числом в скобках (две и больше), схлопываем в одну: название без числа,
 * цена и длительность — самого простого варианта (дешёвого; при равных — короткого). Запись идёт на него, врач уточнит на приёме.
 * Остальные услуги — как есть, порядок сохраняем. {@link variantsOf} — все варианты строки (для проверки «врач это делает»).
 */
export function collapseVariants<T extends Variantable>(items: readonly T[]): { list: T[]; variantsOf: (id: number | undefined) => T[] } {
  const groups = new Map<string, T[]>()
  for (const s of items) {
    const base = baseOf(s)
    if (base) groups.set(key(base), [...(groups.get(key(base)) ?? []), s])
  }
  const cost = (s: T) => s.priceSom ?? Number.POSITIVE_INFINITY
  const rep = new Map<string, T>()
  for (const [k, list] of groups) {
    if (list.length < 2) continue
    const simplest = [...list].sort((a, b) => cost(a) - cost(b) || (a.durationMinutes ?? 0) - (b.durationMinutes ?? 0))[0]!
    rep.set(k, { ...simplest, name: capital(baseOf(list[0]!)!) })
  }
  const variants = new Map<number, T[]>()
  const out: T[] = []
  const placed = new Set<string>()
  for (const s of items) {
    const base = baseOf(s)
    const k = base ? key(base) : null
    const merged = k ? rep.get(k) : undefined
    if (!k || !merged) {
      out.push(s)
      if (s.id != null) variants.set(s.id, [s])
      continue
    }
    if (s.id != null) variants.set(s.id, groups.get(k)!)
    if (!placed.has(k)) {
      placed.add(k)
      out.push(merged)
    }
  }
  return { list: out, variantsOf: (id) => (id == null ? [] : variants.get(id) ?? []) }
}

/**
 * Услуги прайса, которые различаются только числом в скобках («Лечение каналов (1)…(4)»): две и больше. Руководителю —
 * «Собрать в одну услугу». Уже собранные ({@link Variantable.variantOf}) сюда не попадают.
 */
export function looseVariants<T extends Variantable>(items: readonly T[]): { base: string; items: T[] }[] {
  const groups = new Map<string, { base: string; items: T[] }>()
  for (const s of items) {
    const base = s.variantOf ? null : baseName(s.name)
    if (!base) continue
    const g = groups.get(key(base))
    if (g) g.items.push(s)
    else groups.set(key(base), { base: capital(base), items: [s] })
  }
  return [...groups.values()].filter((g) => g.items.length >= 2)
}

/** Подпись варианта для «Лечение каналов (3)»: про каналы — «3 канала», иначе просто «3». */
export function looseLabel(name: string): string {
  const n = Number(/\(\s*(\d+)\s*\)\s*$/.exec(name)?.[1])
  if (!n) return ''
  return /канал/i.test(name) ? `${n} ${plural(n, 'канал', 'канала', 'каналов')}` : String(n)
}

/** Строка прайса: услуга сама по себе или услуга с вариантами ({@code variants} — от дешёвого к дорогому). */
export type PriceRow<T> = { key: string; first: T; base: string | null; variants: T[] }

/** Варианты одной услуги — одной строкой на месте первого; услуги без вариантов — как есть. */
export function priceRows<T extends Variantable>(items: readonly T[]): PriceRow<T>[] {
  const rows: PriceRow<T>[] = []
  const byBase = new Map<string, PriceRow<T>>()
  for (const s of items) {
    const row = s.variantOf ? byBase.get(s.variantOf) : undefined
    if (row) {
      row.variants.push(s)
      continue
    }
    const fresh = { key: s.variantOf ? `v:${s.variantOf}` : String(s.id), first: s, base: s.variantOf ?? null, variants: [s] }
    if (s.variantOf) byBase.set(s.variantOf, fresh)
    rows.push(fresh)
  }
  const cost = (s: T) => s.priceSom ?? Number.POSITIVE_INFINITY
  for (const r of byBase.values()) {
    r.variants.sort((a, b) => cost(a) - cost(b) || (a.durationMinutes ?? 0) - (b.durationMinutes ?? 0))
    r.first = r.variants[0]!
  }
  return rows
}

/** Варианты по количеству («1 канал», «2 канала»: у всех разные числа и одно слово) — по возрастанию; иначе null («простой»). */
export function countVariants<T extends Variantable>(variants: readonly T[]): T[] | null {
  const parsed = variants.map((s) => ({ s, m: /^(\d+)(?:\s+(\p{L}+))?$/u.exec(s.variant ?? '') }))
  if (parsed.some((x) => !x.m) || new Set(parsed.map((x) => Number(x.m![1]))).size !== parsed.length) return null
  // «канал», «канала», «каналов» — одно слово: сверяем начало
  if (new Set(parsed.map((x) => (x.m![2] ?? '').toLowerCase().slice(0, 3))).size > 1) return null
  return parsed.sort((a, b) => Number(a.m![1]) - Number(b.m![1])).map((x) => x.s)
}

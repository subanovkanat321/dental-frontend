/** Услуга прайса — то, что нужно для схлопывания вариантов. */
type Variantable = { id?: number; name?: string | null; priceSom?: number | null; durationMinutes?: number | null }

const SUFFIX = /\s*\(\s*\d+\s*\)\s*$/

/** «Лечение каналов (3)», «Лечение каналов( 3)» → «Лечение каналов»; без числа в скобках — null. */
function baseName(name: string | null | undefined): string | null {
  const n = (name ?? '').trim()
  return SUFFIX.test(n) ? n.replace(SUFFIX, '').trim() : null
}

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
    const base = baseName(s.name)
    if (base) groups.set(key(base), [...(groups.get(key(base)) ?? []), s])
  }
  const cost = (s: T) => s.priceSom ?? Number.POSITIVE_INFINITY
  const rep = new Map<string, T>()
  for (const [k, list] of groups) {
    if (list.length < 2) continue
    const simplest = [...list].sort((a, b) => cost(a) - cost(b) || (a.durationMinutes ?? 0) - (b.durationMinutes ?? 0))[0]!
    rep.set(k, { ...simplest, name: capital(baseName(list[0]!.name)!) })
  }
  const variants = new Map<number, T[]>()
  const out: T[] = []
  const placed = new Set<string>()
  for (const s of items) {
    const base = baseName(s.name)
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

/** Группы услуг прайса, которые различаются только числом в скобках («Лечение каналов (1)…(4)»): две и больше. Для подсказки руководителю. */
export function variantGroups<T extends Variantable>(items: readonly T[]): { base: string; count: number }[] {
  const groups = new Map<string, { base: string; count: number }>()
  for (const s of items) {
    const base = baseName(s.name)
    if (!base) continue
    const g = groups.get(key(base))
    if (g) g.count += 1
    else groups.set(key(base), { base: capital(base), count: 1 })
  }
  return [...groups.values()].filter((g) => g.count >= 2)
}

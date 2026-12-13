import type { Schemas } from '../api/client'

/**
 * Брекеты (V446): подписи и подсказки журнала ортодонта — дуги, лигатуры, пружины, резинки. Размеры и порядок смены дуг
 * считает сервер (`/api/ortho/wire-sizes`); здесь — только «какая следующая» для подсветки кнопки и текст строк.
 */
export type OrthoItem = Schemas['OrthoItemsItem']
export type OrthoLog = Schemas['OrthoItemsLog']
export type OrthoKind = OrthoItem['kind']
export type WireSize = Schemas['OrthoItemsWireSize']
export type Jaw = NonNullable<OrthoItem['jaw']>
export type Material = NonNullable<OrthoItem['material']>
export type Variant = NonNullable<OrthoItem['variant']>
export type Force = NonNullable<OrthoItem['force']>
export type Side = NonNullable<OrthoItem['side']>

/** Вид записи: значок (не эмодзи — в строке истории ровно) и название. */
export const KINDS: Record<OrthoKind, { icon: string; title: string }> = {
  WIRE: { icon: '⌒', title: 'Дуга' },
  LIGATURE: { icon: '◦', title: 'Лигатуры' },
  SPRING: { icon: '≈', title: 'Пружина' },
  ELASTIC: { icon: '∞', title: 'Резинки' },
}

export const JAWS: Record<Jaw, string> = { UPPER: 'Верх', LOWER: 'Низ' }

export const WIRE_MATERIALS: [Material, string][] = [['NITI', 'NiTi'], ['CU_NITI', 'Термо NiTi'], ['SS', 'Сталь'], ['TMA', 'TMA']]
export const SPRING_MATERIALS: [Material, string][] = [['NITI', 'NiTi'], ['SS', 'Сталь']]
const MATERIAL: Record<Material, string> = { NITI: 'NiTi', CU_NITI: 'термо NiTi', SS: 'сталь', TMA: 'TMA' }

export const LIGATURES: [Variant, string][] = [['ELASTIC', 'Эластичные'], ['METAL', 'Металлические'], ['SELF_LIGATING', 'Самолигирующие (без лигатур)']]
export const SPRINGS: [Variant, string][] = [['OPEN', 'Открывающая'], ['CLOSED', 'Закрывающая']]
export const ELASTICS: [Variant, string][] = [['CLASS_II', 'II класс'], ['CLASS_III', 'III класс'], ['VERTICAL', 'Вертикальные'], ['TRIANGLE', 'Треугольные'], ['CROSS', 'Крест']]
export const ELASTIC_SIZES = ['1/8', '3/16', '1/4', '5/16']
export const FORCES: [Force, string][] = [['LIGHT', 'Лёгкие'], ['MEDIUM', 'Средние'], ['HEAVY', 'Тяжёлые']]
export const SIDES: [Side, string][] = [['LEFT', 'Слева'], ['RIGHT', 'Справа'], ['BOTH', 'С двух сторон']]
export const LIGATURE_COLORS = ['прозрачные', 'серые', 'синие', 'голубые', 'розовые', 'красные', 'фиолетовые', 'зелёные', 'чёрные']

const label = (list: [string, string][], key?: string | null) => list.find(([k]) => k === key)?.[1]

/** «16 круглая NiTi», «Эластичные лигатуры, синие», «II класс 3/16″, средние, с двух сторон · круглосуточно». */
export function itemText(i: OrthoItem): string {
  switch (i.kind) {
    case 'WIRE':
      return [i.label, i.shape === 'RECT' ? 'прямоугольная' : 'круглая', i.material ? MATERIAL[i.material] : ''].filter(Boolean).join(' ')
    case 'LIGATURE':
      return i.variant === 'SELF_LIGATING' ? 'Самолигирующие, без лигатур'
        : [`${label(LIGATURES, i.variant) ?? ''} лигатуры`, i.detail].filter(Boolean).join(', ')
    case 'SPRING':
      return [[label(SPRINGS, i.variant), 'пружина', i.material ? MATERIAL[i.material] : ''].filter(Boolean).join(' '), i.detail]
        .filter(Boolean).join(', ')
    case 'ELASTIC': {
      const kind = label(ELASTICS, i.variant) ?? ''
      // «II класс» — римские цифры заглавными, остальное — со строчной: «Резинки вертикальные»
      const main = [`Резинки ${kind.startsWith('I') ? kind : kind.toLowerCase()}`, i.size ? `${i.size}″` : ''].filter(Boolean).join(' ')
      const rest = [label(FORCES, i.force)?.toLowerCase(), label(SIDES, i.side)?.toLowerCase()].filter(Boolean).join(', ')
      return [main + (rest ? `, ${rest}` : ''), i.detail].filter(Boolean).join(' · ')
    }
  }
}

/** Следующая дуга по порядку смены (список с сервера уже по порядку); ещё не ставили — первая. */
export function nextSize(sizes: WireSize[], last?: string | null): WireSize | undefined {
  if (!last) return sizes[0]
  const i = sizes.findIndex((s) => s.size === last)
  return i < 0 ? undefined : sizes[i + 1]
}

/** '2026-11-12' → «12.11.2026». */
export function dateText(date: string): string {
  const [y, m, d] = date.split('-')
  return `${d}.${m}.${y}`
}

/** Сколько стоит: «сегодня», «3 дн. назад», «4 нед. назад», «3 мес. назад». */
export function ago(date: string, today: string): string {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000)
  if (days <= 0) return 'сегодня'
  if (days < 14) return `${days} дн. назад`
  if (days < 91) return `${Math.floor(days / 7)} нед. назад`
  return `${Math.floor(days / 30)} мес. назад`
}

/** Последняя запись этого вида (на этой челюсти) — для «Как в прошлый раз». Журнал с сервера — новые сверху. */
export function lastOf(items: OrthoItem[], kind: OrthoKind, jaw?: Jaw): OrthoItem | undefined {
  return items.find((i) => i.kind === kind && (jaw == null || i.jaw === jaw))
}

/** Услуги приёма про брекеты — блок сразу открыт и подсвечен. */
export function orthoFromServices(names: string[]): boolean {
  return names.some((n) => /брекет|ортодонт|(^|[^а-яё])дуг[аиу]|лигатур|элайнер|трейнер/i.test(n))
}

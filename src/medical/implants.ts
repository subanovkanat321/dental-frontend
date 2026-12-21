import type { Schemas } from '../api/client'

/**
 * Имплант подробно и протез на дугу (V442 бэкенда): подписи, кость по номеру зуба и готовые схемы полной дуги.
 * Схемы — черновик для проверки врачом (docs/research/implants.md бэкенда): точную схему решает хирург по КТ.
 */

export type Implant = Schemas['ToothImplant']
export type ImplantKind = NonNullable<Implant['kind']>
export type ImplantSite = NonNullable<Implant['site']>
export type ImplantAxis = NonNullable<Implant['axis']>
export type ImplantTop = NonNullable<Implant['top']>
export type Prosthesis = Schemas['ProsthesesView']
export type ProsthesisKind = Prosthesis['kind']

export const IMPLANT_KINDS: Record<ImplantKind, string> = {
  REGULAR: 'Обычный',
  ZYGOMATIC: 'Скуловой',
  PTERYGOID: 'Птеригоидный',
  BASAL: 'Базальный',
  MINI: 'Мини-имплант',
}

export const IMPLANT_SITES: Record<ImplantSite, string> = {
  MAXILLA_FRONT: 'Верхняя челюсть, передний отдел',
  MAXILLA_SIDE: 'Верхняя челюсть, боковой отдел',
  TUBEROSITY: 'Бугор верхней челюсти',
  PTERYGOID: 'Крыловидный отросток',
  ZYGOMA: 'Скуловая кость',
  NASOPALATINE: 'Носонёбная зона',
  MANDIBLE_FRONT: 'Нижняя челюсть, межподбородочная зона',
  MANDIBLE_SIDE: 'Нижняя челюсть, боковой отдел',
}

export const IMPLANT_AXES: Record<ImplantAxis, string> = { STRAIGHT: 'Прямой', TILTED: 'Наклонный' }

export const IMPLANT_TOPS: Record<ImplantTop, string> = {
  HEALING: 'Формирователь',
  MULTI_UNIT: 'Мультиюнит',
  ABUTMENT: 'Абатмент',
  LOCATOR: 'Локатор',
}

export const PROSTHESIS_KINDS: Record<ProsthesisKind, [string, string]> = {
  FIXED_TEMPORARY: ['Временный несъёмный', 'Временный несъёмный протез на имплантах'],
  FIXED_PERMANENT: ['Постоянный несъёмный', 'Постоянный несъёмный протез на имплантах'],
  OVERDENTURE: ['Съёмный на имплантах', 'Съёмный протез на имплантах'],
  BRIDGE: ['Мост', 'Мостовидный протез'],
}

/** Подсказки поля «Материал» — врач впишет своё. */
export const MATERIALS = ['Пластмасса (PMMA)', 'Металлопластмасса', 'Титан + композит', 'Титан + керамика', 'Цирконий']

function upper(n: number): boolean {
  const q = Math.floor(n / 10)
  return q === 1 || q === 2 || q === 5 || q === 6
}

/**
 * Кость по умолчанию — как на сервере (ToothImplant.siteFor): скуловой — скуловая кость, птеригоидный — крыловидный отросток;
 * верхние 1–3 — передний отдел, 4–6 — боковой, 7–8 — бугор; нижние 1–4 — межподбородочная зона, 5–8 — боковой отдел.
 */
export function siteFor(n: number, kind?: ImplantKind | null): ImplantSite {
  if (kind === 'ZYGOMATIC') return 'ZYGOMA'
  if (kind === 'PTERYGOID') return 'PTERYGOID'
  const pos = n % 10
  if (upper(n)) return pos <= 3 ? 'MAXILLA_FRONT' : pos <= 6 ? 'MAXILLA_SIDE' : 'TUBEROSITY'
  return pos <= 4 ? 'MANDIBLE_FRONT' : 'MANDIBLE_SIDE'
}

/** Отмечено ли хоть что-то. */
export function hasImplantInfo(i?: Implant | null): i is Implant {
  return Boolean(i && (i.kind || i.site || i.axis || i.top))
}

/**
 * Коротко: «наклонный, мультиюнит · нижняя челюсть, межподбородочная зона» — подсказка на схеме, список отмеченных, план.
 * Кость не отмечена — по номеру зуба. Ничего не отмечено — ''.
 */
export function implantText(n: number, i?: Implant | null): string {
  if (!hasImplantInfo(i)) return ''
  const parts = [i.kind && i.kind !== 'REGULAR' ? IMPLANT_KINDS[i.kind].toLowerCase() : '', i.axis ? IMPLANT_AXES[i.axis].toLowerCase() : '',
    i.top ? IMPLANT_TOPS[i.top].toLowerCase() : ''].filter(Boolean)
  const where = IMPLANT_SITES[i.site ?? siteFor(n, i.kind)].toLowerCase()
  return parts.length ? `${parts.join(', ')} · ${where}` : where
}

/** Порядок зубов вдоль дуги — как на карте и на сервере (Prostheses.UPPER/LOWER). */
export const UPPER_ARCH = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
export const LOWER_ARCH = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]

export type Jaw = 'upper' | 'lower'

export function jawOf(n: number): Jaw {
  return upper(n) ? 'upper' : 'lower'
}

/** Сплошной ряд от первого до последнего выбранного зуба одной челюсти (по порядку дуги). */
export function span(jaw: Jaw, teeth: readonly number[]): number[] {
  const arch = jaw === 'upper' ? UPPER_ARCH : LOWER_ARCH
  const idx = teeth.map((n) => arch.indexOf(n)).filter((i) => i >= 0)
  if (idx.length === 0) return []
  return arch.slice(Math.min(...idx), Math.max(...idx) + 1)
}

export type SupportDraft = { number: number; kind: ImplantKind; axis: ImplantAxis; top: ImplantTop | ''; site: ImplantSite }

export type Preset = {
  key: string
  title: string
  hint: string
  kind: ProsthesisKind
  bar?: boolean
  /** ряд протеза: [от, до] по дуге */
  span: Record<Jaw, [number, number]>
  supports: Record<Jaw, { n: number; kind?: ImplantKind; axis: ImplantAxis; top?: ImplantTop }[]>
}

/**
 * Наклонные при All-on-4 записаны на 14/24/34/44: так отмечают слот, где имплант входит в кость; выходит протезная часть в зоне
 * второго премоляра (в 3D-схеме атласа платформа именно там). Врач при необходимости меняет зуб вручную.
 * Готовые схемы полной дуги — черновик (проверить врачу): All-on-4 — 2 прямых спереди и 2 наклонных (~30–45°) дистальных
 * (верх — 12/22 и 14/24 перед пазухой, низ — 32/42 и 34/44 перед ментальными отверстиями); All-on-6 — 12, 14, 16 / 22, 24, 26
 * (низ 32, 34, 36 / 42, 44, 46); скуловые 2 + 2 — скуловые с выходом в зоне 15/25 и 2 обычных спереди; съёмный на 2 имплантах —
 * в зоне клыков, на локаторах. Мультиюнит — у несъёмных.
 */
export const PRESETS: Preset[] = [
  {
    key: 'all-on-4', title: 'All-on-4', hint: '2 прямых спереди, 2 наклонных сзади', kind: 'FIXED_TEMPORARY',
    span: { upper: [16, 26], lower: [46, 36] },
    supports: {
      upper: [{ n: 14, axis: 'TILTED' }, { n: 12, axis: 'STRAIGHT' }, { n: 22, axis: 'STRAIGHT' }, { n: 24, axis: 'TILTED' }],
      lower: [{ n: 44, axis: 'TILTED' }, { n: 42, axis: 'STRAIGHT' }, { n: 32, axis: 'STRAIGHT' }, { n: 34, axis: 'TILTED' }],
    },
  },
  {
    key: 'all-on-6', title: 'All-on-6', hint: '6 имплантов', kind: 'FIXED_TEMPORARY',
    span: { upper: [16, 26], lower: [46, 36] },
    supports: {
      upper: [16, 14, 12, 22, 24, 26].map((n) => ({ n, axis: 'STRAIGHT' as const })),
      lower: [46, 44, 42, 32, 34, 36].map((n) => ({ n, axis: 'STRAIGHT' as const })),
    },
  },
  {
    key: 'zygoma', title: 'Скуловые 2 + 2', hint: 'верхняя челюсть: 2 скуловых и 2 обычных спереди', kind: 'FIXED_TEMPORARY',
    span: { upper: [16, 26], lower: [46, 36] },
    supports: {
      upper: [{ n: 15, kind: 'ZYGOMATIC', axis: 'TILTED' }, { n: 12, axis: 'STRAIGHT' }, { n: 22, axis: 'STRAIGHT' },
        { n: 25, kind: 'ZYGOMATIC', axis: 'TILTED' }],
      lower: [],
    },
  },
  {
    key: 'overdenture', title: 'Съёмный на 2 имплантах', hint: 'в зоне клыков, на локаторах', kind: 'OVERDENTURE',
    span: { upper: [16, 26], lower: [46, 36] },
    supports: {
      upper: [{ n: 13, axis: 'STRAIGHT', top: 'LOCATOR' }, { n: 23, axis: 'STRAIGHT', top: 'LOCATOR' }],
      lower: [{ n: 43, axis: 'STRAIGHT', top: 'LOCATOR' }, { n: 33, axis: 'STRAIGHT', top: 'LOCATOR' }],
    },
  },
]

/** Схема на челюсть: ряд и опоры с костью по номеру зуба; у несъёмного по умолчанию — мультиюнит. */
export function applyPreset(p: Preset, jaw: Jaw): { teeth: number[]; supports: SupportDraft[] } {
  const [from, to] = p.span[jaw]
  return {
    teeth: span(jaw, [from, to]),
    supports: p.supports[jaw].map((s) => {
      const kind = s.kind ?? 'REGULAR'
      return { number: s.n, kind, axis: s.axis, top: s.top ?? (p.kind === 'OVERDENTURE' ? 'LOCATOR' : 'MULTI_UNIT'), site: siteFor(s.n, kind) }
    }),
  }
}

/** Опора по умолчанию — когда врач отмечает зуб опорой сам. */
export function newSupport(n: number, kind: ProsthesisKind): SupportDraft {
  return { number: n, kind: 'REGULAR', axis: 'STRAIGHT', top: kind === 'OVERDENTURE' ? 'LOCATOR' : kind === 'BRIDGE' ? 'ABUTMENT' : 'MULTI_UNIT', site: siteFor(n) }
}

/** Этап плана на имплант: «Установка импланта: наклонный, мультиюнит · верхняя челюсть, боковой отдел». */
export function implantStepTitle(s: SupportDraft): string {
  const what = s.kind === 'REGULAR' ? 'Установка импланта' : `${IMPLANT_KINDS[s.kind]} имплант`
  return `${what}: ${implantText(s.number, { kind: s.kind, axis: s.axis, top: s.top || undefined, site: s.site })}`
}

/** Протез одной строкой: «Постоянный несъёмный протез на имплантах, на балке, 16–26 · опоры 16, 14, 12». */
export function prosthesisText(p: Prosthesis): string {
  const t = p.teeth
  const head = [PROSTHESIS_KINDS[p.kind][1] + (p.bar ? ', на балке' : ''), `${t[0]}–${t[t.length - 1]}`, p.material].filter(Boolean).join(', ')
  return p.supports.length ? `${head} · опоры ${p.supports.join(', ')}` : head
}

/** Номер зуба → протез, в который он входит (на одном зубе — один протез: новый заменяет прежний). */
export function prosthesisByTooth(list?: readonly Prosthesis[]): Map<number, Prosthesis> {
  const out = new Map<number, Prosthesis>()
  for (const p of list ?? []) for (const n of p.teeth) out.set(n, p)
  return out
}

/**
 * Схема по услугам приёма (2026-12-13, владелец: «сделал услугу All-on-4 — как это отметить?»): кнопка под картой
 * открывает протез сразу с ней. Челюсть — если в названии услуги есть «верх/низ».
 */
export function presetFromServices(names: readonly string[]): { preset: string; jaw: Jaw | null } | null {
  for (const raw of names) {
    const n = raw.toLowerCase()
    const jaw: Jaw | null = /нижн|низ/.test(n) ? 'lower' : /верхн|верх/.test(n) ? 'upper' : null
    if (/all[\s-]*on[\s-]*4/.test(n)) return { preset: 'all-on-4', jaw }
    if (/all[\s-]*on[\s-]*[68]/.test(n)) return { preset: 'all-on-6', jaw }
    if (/скулов/.test(n)) return { preset: 'zygoma', jaw: 'upper' }
    if (/съ[её]мн.*(имплант|балк|замк|локатор)|на балке|на замках|локатор/.test(n)) return { preset: 'overdenture', jaw }
  }
  return null
}

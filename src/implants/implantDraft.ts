import type { Schemas } from '../api/client'
import type { Implant, KnownSize, KnownSystem, Label } from './api'
import { inputNumber, parseNumber } from './text'

/** Имплант в форме: всё строками, как в полях ввода. tooth null — зуб ещё не выбран (наклеек больше, чем зубов). */
export type Draft = {
  key: number
  tooth: number | null
  system: string
  platform: string
  article: string
  lot: string
  diameter: string
  length: string
  torque: string
  isq: string
  note: string
  /** Срок годности с наклейки — на сервер не уходит, только предупредить */
  expiresOn?: string
}

export type DraftProblems = Partial<Record<'tooth' | 'system' | 'diameter' | 'length' | 'torque' | 'isq', string>>

const EMPTY = { system: '', platform: '', article: '', lot: '', diameter: '', length: '', torque: '', isq: '', note: '' }

/** Новый имплант: система — та, что клиника ставит чаще всего (если она одна на все последние записи — печатать не надо). */
export function newDraft(key: number, tooth: number | null, system = ''): Draft {
  return { key, tooth, ...EMPTY, system }
}

export function draftOf(i: Implant): Draft {
  return {
    key: i.id, tooth: i.tooth, system: i.system, platform: i.platform, article: i.article, lot: i.lot, diameter: inputNumber(i.diameterMm),
    length: inputNumber(i.lengthMm), torque: inputNumber(i.torqueNcm), isq: inputNumber(i.isq), note: i.note,
  }
}

/** С наклейки — всё, что на ней прочиталось; чего на ней нет, остаётся как было. */
export function withLabel(d: Draft, l: Label): Draft {
  return {
    ...d,
    system: l.system || d.system, platform: l.platform || d.platform, article: l.article || d.article, lot: l.lot || d.lot,
    diameter: l.diameterMm == null ? d.diameter : inputNumber(l.diameterMm), length: l.lengthMm == null ? d.length : inputNumber(l.lengthMm),
    expiresOn: l.expiresOn ?? d.expiresOn,
  }
}

/**
 * Наклейки по порядку — имплантам формы: сначала тем, у кого партия ещё не записана. Наклеек больше — добавляем импланты без
 * зуба: врач выберет зуб сам.
 */
export function applyLabels(drafts: Draft[], labels: Label[], nextKey: () => number): Draft[] {
  const left = [...labels]
  const filled = drafts.map((d) => {
    const label = d.lot ? undefined : left.shift()
    return label ? withLabel(d, label) : d
  })
  return [...filled, ...left.map((l) => withLabel(newDraft(nextKey(), null), l))]
}

const outOf = (text: string, min: number, max: number) => {
  const n = parseNumber(text)
  return n !== undefined && !(n >= min && n <= max)
}

/** Что мешает записать; пусто — можно отправлять. Пределы — как на сервере. */
export function problemsOf(d: Draft, elsewhere: boolean): DraftProblems {
  const bad: DraftProblems = {}
  if (d.tooth == null) bad.tooth = 'Выберите зуб'
  if (!d.system.trim() && !elsewhere) bad.system = 'Напишите систему — она на наклейке'
  if (outOf(d.diameter, 1, 10)) bad.diameter = 'Диаметр — от 1 до 10 мм'
  if (outOf(d.length, 3, 70)) bad.length = 'Длина — от 3 до 70 мм'
  if (outOf(d.torque, 1, 100)) bad.torque = 'Усилие — от 1 до 100'
  if (outOf(d.isq, 1, 100)) bad.isq = 'ISQ — от 1 до 100'
  return bad
}

export function detailsOf(d: Draft): Schemas['ImplantsDetails'] {
  const whole = (text: string) => { const n = parseNumber(text); return n === undefined ? undefined : Math.round(n) }
  return {
    system: d.system.trim(), article: d.article.trim(), lot: d.lot.trim(), platform: d.platform.trim(), diameterMm: parseNumber(d.diameter),
    lengthMm: parseNumber(d.length), torqueNcm: whole(d.torque), isq: whole(d.isq), note: d.note.trim(),
  }
}

/** Та же система в прежних записях клиники — по ней подсказываем размеры. */
export function knownOf(systems: KnownSystem[], system: string): KnownSystem | undefined {
  const s = system.trim().toLowerCase()
  return s ? systems.find((k) => k.system.toLowerCase() === s) : undefined
}

const sameSize = (d: Draft, s: KnownSize) => d.diameter === inputNumber(s.diameterMm) && d.length === inputNumber(s.lengthMm)

/** Размер, который у этой системы уже ставили и который сейчас в полях. */
export function sizeOf(systems: KnownSystem[], d: Draft): KnownSize | undefined {
  return knownOf(systems, d.system)?.sizes.find((s) => sameSize(d, s))
}

/**
 * Поменять систему или размер. Номер по каталогу и платформа пришли вместе с прежним размером — у нового импланта они другие:
 * убираем, чтобы в паспорт не попало чужое. Вписали руками — остаются.
 */
export function withSize(d: Draft, patch: Partial<Pick<Draft, 'system' | 'diameter' | 'length'>>, systems: KnownSystem[]): Draft {
  const before = sizeOf(systems, d)
  const next = { ...d, ...patch }
  if (!before || sizeOf(systems, next) === before) return next
  return { ...next, article: d.article === before.article ? '' : d.article, platform: d.platform === before.platform ? '' : d.platform }
}

/** Размер кнопкой — вместе с его номером по каталогу и платформой. */
export function pickSize(d: Draft, s: KnownSize, systems: KnownSystem[]): Draft {
  const next = withSize(d, { diameter: inputNumber(s.diameterMm), length: inputNumber(s.lengthMm) }, systems)
  return { ...next, article: s.article || next.article, platform: s.platform || next.platform }
}

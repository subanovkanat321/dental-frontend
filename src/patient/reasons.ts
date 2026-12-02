import type { ServiceGroup } from '../clinic/services'

/**
 * «Причина визита» — первый шаг записи пациента (идеи с сайта olio.kg, 2026-12-01): пациент нажимает понятное
 * «Болит зуб», а не ищет в прайсе «Первичный осмотр». Каждый чип сам выбирает услугу клиники — по разделу прайса
 * (V169) и словам в названии; нет подходящей услуги — чипа нет. Выбор услуги — только подсказка: время, цену и врачей
 * всё равно проверяет сервер, а «Другое — все услуги» ведёт к полному прайсу.
 */
export type ReasonKey = 'pain' | 'exam' | 'treat' | 'kid' | 'clean' | 'remove' | 'ortho' | 'unsure'

/**
 * Порядок чипов на экране. «Лечение» и «Ортодонтия» — с 2026-12-02 (владелец: «как на olio — варианты, а не детализация;
 * потом врач поменяет услугу»): общие слова вместо прайса, услугу уточнит клиника.
 */
export const REASON_KEYS: readonly ReasonKey[] = ['pain', 'exam', 'treat', 'clean', 'remove', 'ortho', 'kid', 'unsure']

export const REASON_EMOJI: Record<ReasonKey | 'other', string> = {
  pain: '😣', exam: '🔍', treat: '🩹', kid: '🧒', clean: '✨', remove: '🦷', ortho: '😁', unsure: '🤔', other: '📋',
}

type Svc = { id: number; name: string; group?: ServiceGroup | null }

export type Reason<S extends Svc> = { key: ReasonKey; service: S }

const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е')

/**
 * Услуга под правило: из разделов {@code groups} или со словом из {@code names} в названии; без слов {@code avoid}.
 * Сначала — с первым словом из {@code prefer} (по порядку слов), среди них — с самым коротким названием («Удаление
 * зуба», а не «Удаление зуба мудрости»); иначе первая по прайсу.
 */
function pick<S extends Svc>(services: S[], rule: { groups: ServiceGroup[]; names: string[]; prefer: string[]; avoid?: string[] }): S | null {
  const avoid = rule.avoid ?? []
  const candidates = services.filter((s) => {
    const name = norm(s.name)
    if (avoid.some((w) => name.includes(w))) return false
    return (s.group != null && rule.groups.includes(s.group)) || rule.names.some((w) => name.includes(w))
  })
  for (const word of rule.prefer) {
    const hits = candidates.filter((s) => norm(s.name).includes(word))
    if (hits.length) return hits.reduce((a, b) => (b.name.length < a.name.length ? b : a))
  }
  return candidates[0] ?? null
}

/** Консультация или первичный осмотр взрослого — «Консультация / осмотр» и «Не знаю, что нужно». */
function consult<S extends Svc>(services: S[]): S | null {
  return pick(services, { groups: ['EXAM'], names: ['консультац', 'осмотр'], prefer: ['первичн', 'консультац', 'осмотр'], avoid: ['детск', 'ребен'] })
}

/**
 * Чипы причины визита, которые есть в этой клинике, по порядку {@link REASON_KEYS}. Каждый — с услугой, которую он
 * выберет: «Болит зуб» — «острая боль» / «неотложная помощь», если такая есть, иначе консультация; «Ребёнку» — осмотр
 * из «Детской стоматологии»; «Не знаю» — консультация.
 */
export function visitReasons<S extends Svc>(services: S[]): Reason<S>[] {
  const exam = consult(services)
  const found: Record<ReasonKey, S | null> = {
    pain: pick(services, { groups: [], names: ['остр', 'боль', 'неотлож', 'экстрен'], prefer: ['остр', 'боль'], avoid: ['безбол', 'без бол'] }) ?? exam,
    exam,
    kid: pick(services, { groups: ['KIDS'], names: ['детск', 'ребен'], prefer: ['осмотр', 'консультац'] }),
    clean: pick(services, { groups: ['HYGIENE'], names: ['чистк', 'гигиен'], prefer: ['чистк', 'гигиен'], avoid: ['детск', 'ребен'] }),
    remove: pick(services, { groups: [], names: ['удален'], prefer: ['удален'], avoid: ['детск', 'ребен', 'нерв', 'налет', 'камн'] }),
    // Лечение — из раздела «Терапия» (кариес, пломба), не «острая боль»: для неё свой чип
    treat: pick(services, { groups: ['THERAPY'], names: [], prefer: ['кариес', 'лечени', 'пломб'], avoid: ['детск', 'ребен', 'остр', 'неотлож'] }),
    // Ортодонтия — сначала консультация ортодонта, а не «брекеты под ключ»
    ortho: pick(services, { groups: ['ORTHODONTICS'], names: ['ортодонт', 'брекет', 'элайнер'], prefer: ['консультац', 'осмотр', 'ортодонт'] }),
    unsure: exam,
  }
  return REASON_KEYS.flatMap((key) => (found[key] ? [{ key, service: found[key] }] : []))
}

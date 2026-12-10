import type { GroupRef, Ready } from './groupsModel'

/**
 * Карточки «кого звать» вкладки «Позвать снова» (2026-11-24: в неё слились «Бросили лечение» и «Группы»).
 * Откуда список карточки:
 * - `plans` — «💎 План есть, не записались» (/api/comebacks/plans, 2026-12-05): был на осмотре, получил план, не записан —
 *   дороже остаток плана выше; первая карточка и карточка по умолчанию, когда в ней кто-то есть. С 2026-12-10 в ней же
 *   бывшая «📨 План отправлен» (владелец: две карточки про одних и тех же людей): кому отправили план — пометка в строке и
 *   отбор «📨 Отправлен»; старый адрес …/sent открывает её;
 * - `board` — список «Позвать снова» (/api/comebacks): «Все», «Отменили», «Не пришли», «Пора на осмотр»;
 * - `dropped` — «Бросили лечение» (/api/dropped): статус плана, остаток, «Не напоминать», «Отказался»;
 * - `group` — группа пациентов (/api/patient-groups/members): «Не были 6+ месяцев», «Долг», свои группы.
 * «Позвать всех» у любой карточки, кроме «Все», — группа пациентов с тем же правилом ({@link refOfCard}): для карточек
 * списка «Позвать снова» сервер берёт пациентов из того же списка (segment READY CANCELLED, NO_SHOW, RECALL), для «План
 * есть» — группа PLAN_SENT (имя ключа прежнее, правило — карточки).
 */
export type BoardFilter = 'ALL' | 'CANCELLED' | 'NO_SHOW' | 'RECALL'
export type CardKey = BoardFilter | 'PLAN' | 'DROPPED' | 'LAPSED_6' | 'DEBT' | `group-${number}`
export type CardSource = 'board' | 'plans' | 'dropped' | 'group'

const BOARD: readonly CardKey[] = ['ALL', 'CANCELLED', 'NO_SHOW', 'RECALL']
// «День рождения» — не карточка: у него своя вкладка «Пациенты → Дни рождения» (2026-12-06, владелец: дублировалось)
const READY_CARDS: readonly CardKey[] = ['LAPSED_6', 'DEBT']

export function sourceOf(key: CardKey): CardSource {
  if ((BOARD as readonly string[]).includes(key)) return 'board'
  if (key === 'PLAN') return 'plans'
  return key === 'DROPPED' ? 'dropped' : 'group'
}

/** Группа пациентов карточки — для «Позвать всех», «Что уже делали» и списка своих групп; у «Все» — нет. */
export function refOfCard(key: CardKey): GroupRef | null {
  if (key === 'ALL') return null
  if (key.startsWith('group-')) return { groupId: Number(key.slice(6)) }
  const ready: Ready = key === 'PLAN' ? 'PLAN_SENT' : (key as Ready)
  return { ready }
}

/** Ключ в адресе: #/patients/comeback/<slug> — коротко и без заглавных. Старый …/sent («План отправлен») — «План есть». */
const SLUGS: Record<string, CardKey> = {
  all: 'ALL', plan: 'PLAN', sent: 'PLAN', cancelled: 'CANCELLED', noshow: 'NO_SHOW', recall: 'RECALL', dropped: 'DROPPED',
  lapsed: 'LAPSED_6', debt: 'DEBT',
}

/** У «Все» свой адрес (…/all) с 2026-12-05: без карточки в адресе открывается «План есть», если в нём кто-то есть. */
export function slugOf(key: CardKey): string | null {
  if (key.startsWith('group-')) return key
  return Object.entries(SLUGS).find(([, k]) => k === key)?.[0] ?? null
}

export function keyOfSlug(slug: string | null): CardKey | null {
  if (!slug) return null
  if (/^group-\d{1,12}$/.test(slug)) return slug as CardKey
  return SLUGS[slug] ?? null
}

/** Карточки готовых групп по порядку (после карточек списка «Позвать снова»). */
export const READY_ORDER = READY_CARDS

/** Постоянная карточка — все, кроме своих групп. */
export type FixedCard = Exclude<CardKey, `group-${number}`>

/**
 * Постоянные карточки по порядку: значок и название. Одно место для вкладки (ComebackTab — числа и пояснения к ним) и
 * листа подразделов на телефоне (layout/nav.ts `innerTabsOf`: «Позвать снова ⌄» — сразу на нужную карточку).
 */
export const COMEBACK_CARDS: readonly { key: FixedCard; icon: string; name: string }[] = [
  { key: 'PLAN', icon: '💎', name: 'План есть, не записались' },
  { key: 'ALL', icon: '👥', name: 'Все' },
  { key: 'DROPPED', icon: '🦷', name: 'Бросили лечение' },
  { key: 'CANCELLED', icon: '↩️', name: 'Отменили' },
  { key: 'NO_SHOW', icon: '🚫', name: 'Не пришли' },
  { key: 'RECALL', icon: '🗓', name: 'Пора на осмотр' },
  { key: 'LAPSED_6', icon: '😴', name: 'Не были 6+ месяцев' },
  { key: 'DEBT', icon: '💰', name: 'Долг' },
]

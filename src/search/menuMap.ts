import type { Schemas } from '../api/client'
import { sectionsOf } from '../layout/menuSections'
import { subsOf } from '../layout/nav'
import { ROLES, type GuideRole } from '../site/guide/content'
import { buildIndex, type SearchItem } from './searchIndex'

type Me = Schemas['BookingViewsMe']

const CLINIC: NonNullable<Me['clinic']> = {
  brandName: 'Клиника', workStart: '09:00:00', workEnd: '18:00:00', independentDoctors: false, listed: true, separateSupplies: false,
  settingUp: false, ownHours: false, recallMonths: 6, patientContracts: true,
}
const BASE: Me = {
  doctor: true, admin: false, reception: false, owner: false, platform: false, bookingEnabled: false, daysAhead: 0, canChangeClinic: false,
  waiting: false, hasReception: true, hasCard: false, maxRelatives: 6, platformPasswordShort: false, clinic: CLINIC,
  doctors: [{ id: 1, fullName: 'Врач', active: true, telegramLinked: false }],
}

/**
 * Четыре роли клиники с самым полным меню: пункты, которые открывает флаг клиники («Импланты» — `me.implants`, «Ортодонтия» —
 * `me.ortho`), включены. По ним строятся карта меню для помощника (ниже) и сторож `src/help/known.test.ts`.
 * Появился новый флаг `me.*`, который открывает пункт меню, — включить его здесь, иначе пункт не попадёт ни в карту, ни под сторожа.
 */
export const MENU_ROLES: readonly (readonly [GuideRole, Me])[] = [
  ['admin', { ...BASE, admin: true, doctorId: 1, implants: true, ortho: true }],
  ['doctor', { ...BASE, doctorId: 1, implants: true, ortho: true }],
  ['reception', { ...BASE, reception: true }],
  ['assistant', { ...BASE, assistantOf: [1] }],
]

export type MenuScreen = { item: SearchItem; roles: GuideRole[] }

/** Экраны меню всех ролей клиники — тем же расчётом, что меню и поиск: по одному на ключ, с ролями, которым экран виден. */
export function menuMap(): MenuScreen[] {
  const byId = new Map<string, MenuScreen>()
  for (const [role, who] of MENU_ROLES) {
    const index = buildIndex(who, { sections: sectionsOf(who), subs: (p) => subsOf(p, who), lean: null })
    for (const item of index) {
      if (item.group !== 'screen') continue
      const known = byId.get(item.id)
      if (known) known.roles.push(role)
      else byId.set(item.id, { item, roles: [role] })
    }
  }
  return [...byId.values()]
}

const sameRoles = (a: GuideRole[], b: GuideRole[]) => a.length === b.length && a.every((r) => b.includes(r))

/** «Вся база и поиск» → «вся база и поиск»; «ИИ в клинике», «Telegram…» — как есть. */
const lower = (text: string) => (/^[А-ЯЁ](?![А-ЯЁ])/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text)

/**
 * Карта меню одним markdown — в конец `support/guide.md` бэкенда (её дописывает `guideMarkdown`): какие разделы, подразделы
 * и вкладки есть в программе, что в них (подсказка пункта меню) и кому они видны. Новый пункт меню или вкладка попадают к
 * «Альтрону» сами, при следующем `npm run guide:export`, — даже если раздел руководства о них ещё не написан.
 *
 * Пункт списка — один кусок справки для помощника: раздел со всеми подразделами или подраздел со всеми вкладками. Мелко
 * (строка на экран) не делим: на вопрос со словом «касса» в выдержку ИИ попала бы дюжина строк вместо одной.
 */
export function menuMapMarkdown(): string {
  const names = Object.fromEntries(ROLES)
  const screens = menuMap()
  const all = ROLES.map(([role]) => role)
  const seen = (roles: GuideRole[], parent: GuideRole[] = all) =>
    sameRoles(roles, parent) ? '' : `видят: ${roles.map((r) => names[r]!.toLowerCase()).join(', ')}`
  /**
   * «Название» (подсказка; видят: …). У вкладок (`parent === null`) роли не пишем: кто видит одну вкладку подраздела, у того
   * она — сам подраздел, отдельной строки в меню нет, и «видят» вышло бы неточным.
   */
  const label = ({ item, roles }: MenuScreen, parent?: GuideRole[] | null) => {
    const notes = [item.hint ? lower(item.hint.replace(/\.$/, '')) : '', parent === null ? '' : seen(roles, parent)].filter(Boolean).join('; ')
    return `«${item.title}»${notes ? ` (${notes})` : ''}`
  }
  const kidsOf = (id: string) => {
    const prefix = `${id.startsWith('p:') ? `s:${id.slice(2)}` : id}/`
    return screens.filter((s) => s.item.id.startsWith(prefix) && !s.item.id.slice(prefix.length).includes('/'))
  }
  const lines: string[] = []
  const sections = screens.filter((s) => s.item.id.startsWith('p:'))
  lines.push(`- Разделы меню: ${sections.map((s) => label(s)).join(', ')}. Внизу меню — «Я» (свои настройки) и «Помощь».`)
  for (const section of sections) {
    const subs = kidsOf(section.item.id)
    if (subs.length === 0) continue
    lines.push(`- Раздел «${section.item.title}» — подразделы: ${subs.map((s) => label(s, section.roles)).join('; ')}.`)
    for (const sub of subs) {
      const tabs = kidsOf(sub.item.id)
      if (tabs.length > 0) lines.push(`- «${section.item.title}» → «${sub.item.title}» — внутри: ${tabs.map((t) => label(t, null)).join('; ')}.`)
    }
  }
  for (const [block, prefix] of [['Я', 'm:me/'], ['Помощь', 'm:help/']] as const) {
    const items = screens.filter((s) => s.item.id.startsWith(prefix))
    if (items.length > 0) lines.push(`- «${block}» — пункты: ${items.map((s) => label(s)).join('; ')}.`)
  }
  return ['## Где что в меню', '', ...lines, ''].join('\n')
}

import type { Schemas } from '../api/client'
import { innerTabsOf, type Lean, type Sub } from '../layout/nav'
import { ABOUT_CHAPTERS } from '../clinic/aboutChapters'
import type { Page } from '../lib/route'
import { isAssistant, seesToPay } from '../lib/roles'
import { guideRole } from '../settings/guides'
import { HELP_ITEMS, ME_ITEMS } from '../settings/items'
import { chaptersFor, sectionId } from '../site/guide/content'
import { screenFor } from './helpScreens'
import { SYNONYMS } from './synonyms'
import { norm } from './text'

type Me = Schemas['BookingViewsMe']

/** Действия из поиска: форма или окно, а не экран. */
export type ActionKey = 'new-appointment' | 'new-patient' | 'new-expense' | 'new-staff' | 'new-task' | 'pay' | 'chat' | 'tour'

/** Куда ведёт найденное. */
export type Target =
  | { kind: 'page'; page: Page }
  | { kind: 'sub'; page: Page; sub: string; tab?: string | null }
  | { kind: 'mine'; page: 'me' | 'help'; item: string }
  | { kind: 'action'; action: ActionKey }

export type Group = 'screen' | 'action' | 'help'

/**
 * Строка индекса. `id` — ключ экрана без данных (`s:cash/salary`, `a:new-patient`, `h:kassa/rashody`): по нему
 * «Недавние» и слова «по смыслу» (synonyms.ts). Тексты для сравнения — уже через norm().
 */
export type SearchItem = {
  id: string
  group: Group
  title: string
  /** «Касса», «Настройки → Сообщения пациентам» — путь до экрана */
  crumbs: string[]
  /** Подсказка под названием (из меню) */
  hint?: string
  /** Раздел — для значка */
  icon: Page | 'action' | 'guide'
  target: Target
  /** У раздела руководства — экран, о котором он (helpScreens.ts), и что там сделать */
  screen?: { id: string; then?: string }
  match: { title: string; path: string; synonyms: string[]; keys: string; text: string }
}

/**
 * Что видит меню этой роли — от Shell, тем же расчётом: разделы (`sectionsOf`), подразделы на виду (`visibleSubs`:
 * права и спрятанное без команды) и режим без команды для вкладок «Настроек».
 */
export type IndexContext = {
  sections: readonly { key: Page; title: string }[]
  subs: (page: Page) => Sub[]
  lean: Lean
}

function item(id: string, group: Group, title: string, crumbs: string[], target: Target, icon: SearchItem['icon'], o: { hint?: string; keys?: string; text?: string } = {}): SearchItem {
  return {
    id, group, title, crumbs, target, icon, hint: o.hint,
    match: { title: norm(title), path: norm([...crumbs, title].join(' ')), synonyms: [], keys: norm(`${o.hint ?? ''} ${o.keys ?? ''}`), text: o.text ? norm(o.text) : '' },
  }
}

type ActionDef = { key: ActionKey; title: string; hint: string; icon: SearchItem['icon']; show: (me: Me, has: (id: string) => boolean) => boolean }

/**
 * Действия — только кому они доступны: по тем же правам, что кнопки на экранах (и экран с кнопкой есть в меню роли).
 */
const ACTIONS: ActionDef[] = [
  { key: 'new-appointment', title: 'Новая запись', hint: 'Записать пациента на приём', icon: 'schedule',
    show: (me, has) => has('p:schedule') && Boolean(me.admin || me.reception || me.doctorId != null || isAssistant(me)) },
  { key: 'new-patient', title: 'Добавить пациента', hint: 'Новая карточка пациента', icon: 'patients', show: (_, has) => has('s:patients/all') },
  { key: 'new-expense', title: '＋ Расход', hint: 'Записать расход: аренда, материалы, техник', icon: 'cash', show: (_, has) => has('s:cash/expenses') },
  { key: 'pay', title: 'Отметить оплату', hint: 'Оплата приёма: карточка приёма → «Оплата»', icon: 'cash', show: (me, has) => has('p:schedule') && !isAssistant(me) },
  { key: 'new-staff', title: 'Добавить сотрудника', hint: 'Врач, регистратура, ассистент — имя, роль и вход', icon: 'clinic', show: (me, has) => has('s:clinic/staff') && Boolean(me.admin) },
  { key: 'new-task', title: 'Новая задача', hint: 'Позвонить, напомнить, заказать', icon: 'patients', show: (_, has) => has('s:patients/tasks') },
  { key: 'chat', title: 'Спросить помощника', hint: 'Помощник Tish ответит, где что', icon: 'help', show: (me) => Boolean(me.doctor) },
  { key: 'tour', title: 'Пройти тур ещё раз', hint: 'Короткая экскурсия по Tish', icon: 'help', show: (me) => Boolean(me.doctor) },
]

/** Куда «Отметить оплату»: у кого есть «К оплате на кассе» — туда, иначе в расписание (оплата — в карточке приёма). */
export function payPage(me: Me): Page {
  return seesToPay(me) && !isAssistant(me) ? 'cash' : 'schedule'
}

/**
 * Индекс поиска для роли — один раз на роль (AppSearch держит его в useMemo). Строится из того же, что меню
 * (layout/nav.ts), поэтому новый экран, подраздел или вкладка в nav.ts / settings/items находятся сами, без правок здесь:
 * - разделы и их подразделы на виду (`ctx.subs` — `visibleSubs` от Shell);
 * - вкладки внутри подраздела (`innerTabsOf`: вкладки пунктов «Настроек», карточки «Позвать снова», виды «Рабочего времени»);
 * - пункты «Я» и «Помощи» (settings/items, по их `show`);
 * - действия (ACTIONS) по правам;
 * - разделы руководства для роли (site/guide/content.ts, `chaptersFor`);
 * - слова «по смыслу» (synonyms.ts) — к найденным экранам.
 */
export function buildIndex(me: Me, ctx: IndexContext): SearchItem[] {
  const items: SearchItem[] = []
  for (const s of ctx.sections) {
    const subs = ctx.subs(s.key)
    items.push(item(`p:${s.key}`, 'screen', s.title, [], { kind: 'page', page: s.key }, s.key,
      { keys: subs.map((x) => x.title).join(' ') }))
    for (const sub of subs) {
      items.push(item(`s:${s.key}/${sub.key}`, 'screen', sub.title, [s.title], { kind: 'sub', page: s.key, sub: sub.key }, s.key, { hint: sub.hint }))
      for (const t of innerTabsOf(s.key, sub.key, me, { lean: ctx.lean })) {
        items.push(item(`s:${s.key}/${sub.key}/${(t.slug ?? t.key).toLowerCase()}`, 'screen', t.title, [s.title, sub.title],
          { kind: 'sub', page: s.key, sub: sub.key, tab: t.slug }, s.key))
      }
      // Главы «О клинике» (clinic/aboutChapters): «Предоплата», «Сертификаты» — сразу в главу, раскрытой (#/clinic/about/payment)
      if (s.key === 'clinic' && sub.key === 'about') {
        for (const c of ABOUT_CHAPTERS) {
          if (c.key === 'main' || (c.adminOnly && !me.admin)) continue
          items.push(item(`s:clinic/about/${c.key}`, 'screen', c.title, [s.title, sub.title], { kind: 'sub', page: s.key, sub: sub.key, tab: c.key }, s.key, { hint: c.hint }))
        }
      }
    }
  }
  // «Я» и «Помощь» — внизу меню у всех, кто вошёл; «Помощь» — сотрудникам клиники (как в Shell)
  for (const i of ME_ITEMS) {
    if (!i.hidden && i.show(me)) items.push(item(`m:me/${i.key}`, 'screen', i.title, ['Я'], { kind: 'mine', page: 'me', item: i.key }, 'me', { hint: i.hint }))
  }
  if (me.doctor) {
    for (const i of HELP_ITEMS) {
      if (!i.hidden && i.show(me)) items.push(item(`m:help/${i.key}`, 'screen', i.title, ['Помощь'], { kind: 'mine', page: 'help', item: i.key }, 'help', { hint: i.hint }))
    }
  }
  const ids = new Set(items.map((i) => i.id))
  for (const a of ACTIONS) {
    if (a.show(me, (id) => ids.has(id))) items.push(item(`a:${a.key}`, 'action', a.title, [], { kind: 'action', action: a.key }, a.icon, { hint: a.hint }))
  }
  for (const i of items) if (i.group === 'action') ids.add(i.id)
  if (me.doctor) {
    for (const c of chaptersFor(guideRole(me))) {
      for (const sec of c.sections) {
        const anchor = sectionId(sec)
        items.push({ ...item(`h:${c.id}/${anchor}`, 'help', sec.title, [c.title], { kind: 'mine', page: 'help', item: `guide/${c.id}/${anchor}` }, 'guide',
          { text: [sec.text, ...sec.steps, sec.tip].filter(Boolean).join(' ') }), screen: screenFor(`${c.id}/${anchor}`, (id) => ids.has(id)) ?? undefined })
      }
    }
  }
  attachSynonyms(items)
  return items
}

/** Слова «по смыслу» — к экранам из индекса; ключ `help:<название>` — к разделу руководства с таким названием. */
function attachSynonyms(items: SearchItem[]): void {
  const byId = new Map(items.map((i) => [i.id, i]))
  const byHelpTitle = new Map(items.filter((i) => i.group === 'help').map((i) => [i.title, i]))
  for (const [target, list] of SYNONYMS) {
    const found = target.startsWith('help:') ? byHelpTitle.get(target.slice(5)) : byId.get(target)
    if (found) found.match.synonyms.push(...list.split(',').map(norm).filter(Boolean))
  }
}

/** Сколько слов «по смыслу» в словаре (для руководства и отчёта). */
export function synonymCount(): number {
  return SYNONYMS.reduce((n, [, list]) => n + list.split(',').filter((w) => w.trim()).length, 0)
}

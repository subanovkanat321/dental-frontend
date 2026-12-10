import { createContext, useMemo } from 'react'

import type { Schemas } from '../api/client'
import type { Page } from '../lib/route'
import { useSub } from '../lib/sub'
import { currentSub, subsOf, type Counts, type Sub } from './nav'

type Me = Schemas['BookingViewsMe']

/**
 * Меню (Shell) даёт разделам свои подразделы: вкладки над страницей на компьютере, строка «Раздел · Подраздел ▾»
 * на телефоне (layout/section.tsx) — она открывает тот же лист, что и нажатие на раздел внизу; числа — те же, что в меню.
 */
export type NavApi = {
  openSheet: (page: Page) => void
  /** Чей лист подразделов открыт сейчас (телефон) — для aria-expanded у заголовка «Склад · Материалы ▾» */
  sheet?: Page | null
  /** Подразделы раздела (по правам) */
  subs: (page: Page) => Sub[]
  /** Открытый подраздел раздела */
  active: (page: Page) => string | null
  /** Перейти в подраздел — как из меню */
  go: (page: Page, sub: string) => void
  /** Числа у подразделов: вопросы, лист ожидания */
  counts: Counts
  /** Какие числа заметные (красные): LOUD и «Лист ожидания» с новыми; нет — только LOUD */
  loud?: ReadonlySet<string>
  /** Место панели вкладок (телефон) — первым в рабочей области, вне шапки страницы: так она прилипает к верху */
  tabsSlot: HTMLElement | null
  /** Место «?» подраздела в панели вкладок (`SubHelp`, layout/PageHead.tsx); нет панели — null */
  helpSlot: HTMLElement | null
  /** Панель вкладок отдаёт это место (ref) */
  setHelpSlot: (el: HTMLElement | null) => void
  /** 🔔 Открыть уведомления (кнопка на главном экране телефона) и сколько непрочитанных */
  openBell?: () => void
  /** Открыть поиск по приложению (src/search) — лупа в шапке телефона */
  openSearch?: () => void
  unread?: number
  /** Телефон: открыт раздел из «Ещё» (мини-приложение) — шапка «‹ Название» от Shell, подразделы — вкладками (SubTabs) */
  mini?: boolean
  /** Место «?» в шапке «‹ Название» раздела из «Ещё» (рядом с лупой): вкладки кладут туда свой «?», а не в строку вкладок */
  miniHelpSlot?: HTMLElement | null
}
export const NavContext = createContext<NavApi | null>(null)

/**
 * Подраздел, открытый в разделе: список (по правам), ключ (из адреса или первый) и его название.
 * Им раздел решает, что рисовать, — вместо прежнего useState вкладок.
 */
export function useSection(page: Page, me: Me): { subs: Sub[]; sub: string | null; subTitle: string | null } {
  const subs = useMemo(() => subsOf(page, me), [page, me])
  const chosen = useSub(page)
  const sub = currentSub(subs, chosen)
  return { subs, sub, subTitle: subs.find((s) => s.key === sub)?.title ?? null }
}


import { useContext } from 'react'

import { useItemOf, type Page } from '../lib/route'
import { useMedia } from '../lib/useMedia'
import { NavContext } from './useSection'

/** Разделы со списком пунктов на телефоне: «Настройки», «Клиника», «Платформа». */
const HUB_PAGES: readonly Page[] = ['settings', 'clinic', 'platform']

export function isHubPage(page: Page): boolean {
  return HUB_PAGES.includes(page)
}

/**
 * Показать ли вместо пункта страницу-список (SectionHub): телефон, раздел открыт из «Ещё» (шапка «‹ Название» от Shell) и
 * в адресе нет пункта (#/settings, а не #/settings/messages). Компьютер — как раньше: первый или последний пункт сразу.
 */
export function useHubList(page: Page): boolean {
  const nav = useContext(NavContext)
  const phone = useMedia('(max-width: 760px)')
  const item = useItemOf(page)
  return phone && Boolean(nav?.mini) && isHubPage(page) && !item
}

/** Вкладки подразделов раздела на телефоне не нужны: их заменяет список (SectionHub) и шапка «‹ Пункт». */
export function useHubTabsHidden(page: Page): boolean {
  const nav = useContext(NavContext)
  const phone = useMedia('(max-width: 760px)')
  return phone && Boolean(nav?.mini) && isHubPage(page)
}

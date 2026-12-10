import { useContext, useLayoutEffect } from 'react'

import { openListItem, type Page } from '../lib/route'
import { HubGroups } from './SectionHub'
import { NavContext } from './useSection'

/**
 * Список пунктов раздела на телефоне (2026-12-10, владелец: серые таблетки вкладок над страницей «трудно заметить»; «сначала
 * открыть их, а потом уже перейти к выбранному, а не сразу какую-то открыть»): «Настройки», «Клиника», «Платформа» из «Ещё»
 * открываются списком — ничего не открыто заранее. Строки — те же, что у страницы раздела «Пациентов» и «Кассы»
 * (SectionHub, HubGroups): значок в плашке, название, подсказка в строку, число справа, когда что-то ждёт (те же числа, что
 * в меню: «Обратная связь», «Клиники» платформы), «›»; группы — подзаголовками («Пациентам», «Работа клиники»…).
 *
 * Нажали — пункт на весь экран новой записью (#/settings/messages): шапка «‹ Сообщения пациентам» (Shell) и «назад»
 * телефона возвращают сюда. Пункты — те же, что в меню, по тем же правам (nav.subs: nav.ts subsOf + visibleSubs).
 */
export function ItemsList({ page, title }: { page: Page; title: string }) {
  const nav = useContext(NavContext)
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [])
  if (!nav) return null
  return (
    <section className="section-hub items-list" aria-label={title}>
      <h1 className="sr-only">{title}</h1>
      <HubGroups page={page} title={title} subs={nav.subs(page)} active={null} counts={nav.counts} loud={nav.loud}
        onPick={(sub) => openListItem(page, sub)} />
    </section>
  )
}

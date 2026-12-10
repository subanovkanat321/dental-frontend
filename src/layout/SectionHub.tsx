import { Fragment, useContext, useLayoutEffect, type CSSProperties } from 'react'

import { openHubItem, type Page } from '../lib/route'
import { subHref } from '../lib/sub'
import { countLabel, countOf, isLoud, type Sub } from './nav'
import { NavCount } from './NavCount'
import { SubIcon } from './subIcons'
import { SUB_TONES } from './subIconPaths'
import { NavContext } from './useSection'

/**
 * Список пунктов раздела на телефоне (2026-12-10, владелец: серые таблетки вкладок над страницей «трудно заметить»; «сначала
 * открыть их, а потом уже перейти к выбранному, а не сразу какую-то открыть»): «Настройки», «Клиника», «Платформа» из «Ещё»
 * открываются списком — ничего не открыто заранее. Строка — значок в мягкой плашке, название, подсказка в одну строку,
 * число справа, когда что-то ждёт (те же числа, что в меню: «Обратная связь», «Клиники» платформы), и «›». Группы —
 * мелкими подзаголовками («Пациентам», «Работа клиники»…). Вид — как «Мои настройки» (layout/MeMenu MineList, .mine-me).
 *
 * Нажали — пункт на весь экран новой записью (#/settings/messages): шапка «‹ Сообщения пациентам» (Shell) и «назад»
 * телефона возвращают сюда. Пункты — те же, что в меню, по тем же правам (nav.subs: nav.ts subsOf + visibleSubs).
 */
export function SectionHub({ page, title }: { page: Page; title: string }) {
  const nav = useContext(NavContext)
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [])
  if (!nav) return null
  const subs = nav.subs(page)
  const groups: { group?: string; subs: Sub[] }[] = []
  for (const s of subs) {
    const last = groups[groups.length - 1]
    if (last && last.group === s.group) last.subs.push(s)
    else groups.push({ group: s.group, subs: [s] })
  }
  return (
    <section className="mine-list mine-me section-hub" aria-label={title}>
      <h1 className="sr-only">{title}</h1>
      {groups.map((g, i) => (
        <Fragment key={g.group || `g${i}`}>
          {g.group && <h2 className="hub-group">{g.group}</h2>}
          <div className="mine-rows mine-card">
            {g.subs.map((s) => {
              const n = countOf(nav.counts, page, s.key)
              const tone = SUB_TONES[page]?.[s.key] ?? page
              return (
                <a key={s.key} className="menu-item hub-row" href={subHref(page, s.key)} data-sub={s.key}
                  aria-label={[n ? countLabel(page, s.key, s.title, n) : s.title, s.hint].filter(Boolean).join(' — ')}
                  onClick={(e) => {
                    e.preventDefault()
                    openHubItem(page, s.key)
                  }}>
                  <span className="menu-ico" aria-hidden="true" style={{ color: `var(--ico-${tone})` } as CSSProperties}>
                    <SubIcon page={page} sub={s.key} />
                  </span>
                  <span className="menu-text">
                    <span className="menu-title">{s.title}</span>
                    {s.hint && <span className="menu-hint">{s.hint}</span>}
                  </span>
                  <NavCount n={n} loud={isLoud(nav.loud, page, s.key)} />
                  <span className="menu-chev" aria-hidden="true">›</span>
                </a>
              )
            })}
          </div>
        </Fragment>
      ))}
    </section>
  )
}

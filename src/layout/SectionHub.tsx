import { Fragment, useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react'

import type { Schemas } from '../api/client'
import type { Page } from '../lib/route'
import { subHref } from '../lib/sub'
import { MoreTip, TishNews } from '../more/MoreExtras'
import { sectionHowto } from '../stories/howto'
import { StoriesRow } from '../stories/StoriesRow'
import { countLabel, countOf, isLoud, type Counts, type Sub } from './nav'
import { NavCount } from './NavCount'
import { SubIcon } from './subIcons'
import { SUB_TONES } from './subIconPaths'

type Me = Schemas['BookingViewsMe']

/**
 * Страница раздела нижнего меню телефона (2026-12-10, владелец: «плитки — на всю страницу, как «Ещё», и заполнить полезным
 * по разделу»): «Пациенты», «Касса» и у ассистента «Склад». Открывается повторным нажатием на открытый раздел внизу или
 * строкой «Пациенты · Все ▾» над страницей; «‹», «назад» телефона, свайп от края и ещё одно нажатие на раздел — обратно
 * к экрану раздела (Shell: тот же шаг «назад», что был у листа, lib/back).
 *
 * Сверху вниз: истории «как сделать» по разделу (stories/howto.ts sectionHowto, по правам роли) → подразделы строками по
 * группам (значок в плашке, название, подсказка, число, «›»; открытый подсвечен) → «Совет по разделу» → «Что нового в
 * разделе» (новости Tish по словам раздела; нет — блока нет). Сводка и дела дня — не здесь, а на самом экране раздела
 * (PatientsToday, CashToday): не дублируем.
 *
 * Строки, а не плитки: под названием помещается подсказка «что там», и строку 56px легче попасть пальцем, чем плитку в
 * четыре ряда. Тот же вид, что «Мои настройки» (MineList).
 */
export function SectionHub({ me, section, subs, active, counts, loud, onPick, onClose }: {
  me: Me
  section: { key: Page; title: string }
  subs: Sub[]
  /** Открытый подраздел — подсвечен на своём месте */
  active: string | null
  counts: Counts
  loud?: ReadonlySet<string>
  onPick: (sub: string) => void
  onClose: () => void
}) {
  const page = section.key
  const list = useRef<HTMLDivElement>(null)
  // Открыли — фокус на открытый подраздел (с клавиатуры сразу Enter — вернуться в него), без прокрутки
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('a[aria-current="page"]')?.focus({ preventScroll: true })
  }, [page])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.story-backdrop')) return
      e.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  const stories = useMemo(() => sectionHowto(me, page), [me, page])
  return (
    <section className="section-hub" aria-label={`Раздел «${section.title}»`} data-section={page}>
      <h1 className="sr-only">{section.title}</h1>
      <StoriesRow sets={stories} label={`Как сделать: ${section.title}`} />
      <HubGroups listRef={list} page={page} title={section.title} subs={subs} active={active} counts={counts} loud={loud} onPick={onPick} />
      <MoreTip me={me} section={page} />
      <TishNews me={me} section={page} />
    </section>
  )
}

/**
 * Подразделы строками по группам (значок в плашке, название, подсказка, число, «›»; открытый подсвечен) — страница раздела
 * (SectionHub) и список пунктов «Настроек», «Клиники», «Платформы» на телефоне (layout/ItemsList.tsx): один вид на всё.
 */
export function HubGroups({ listRef, page, title, subs, active, counts, loud, onPick }: {
  listRef?: RefObject<HTMLDivElement | null>
  page: Page
  title: string
  subs: Sub[]
  active: string | null
  counts: Counts
  loud?: ReadonlySet<string>
  onPick: (sub: string) => void
}) {
  // Группы — подписью над своей карточкой (у «Кассы» и «Склада» групп нет — одна карточка)
  const groups: { group?: string; subs: Sub[] }[] = []
  for (const s of subs) {
    const last = groups[groups.length - 1]
    if (last && last.group === s.group) last.subs.push(s)
    else groups.push({ group: s.group, subs: [s] })
  }
  return (
    <div ref={listRef} className="hub-groups">
      {groups.map((g) => (
        <Fragment key={g.group ?? g.subs[0]!.key}>
          {g.group && <h2 className="hub-group">{g.group}</h2>}
          <nav className="hub-rows" aria-label={g.group ?? `Куда перейти: ${title}`}>
            {g.subs.map((s) => {
              const n = countOf(counts, page, s.key)
              const on = s.key === active
              return (
                <a key={s.key} className={on ? 'hub-row on' : 'hub-row'} href={subHref(page, s.key)} data-sub={s.key}
                  aria-current={on ? 'page' : undefined}
                  aria-label={[n ? countLabel(page, s.key, s.title, n) : s.title, s.hint].filter(Boolean).join(' — ')}
                  onClick={(e) => { e.preventDefault(); onPick(s.key) }}>
                  <span className="hub-ico" aria-hidden="true" style={{ '--hub-tone': `var(--ico-${SUB_TONES[page]?.[s.key] ?? page})` } as CSSProperties}><SubIcon page={page} sub={s.key} /></span>
                  <span className="hub-text">
                    <span className="hub-title">{s.title}</span>
                    {s.hint && <span className="hub-hint">{s.hint}</span>}
                  </span>
                  <NavCount n={n} loud={isLoud(loud, page, s.key)} />
                  <span className="menu-chev" aria-hidden="true">›</span>
                </a>
              )
            })}
          </nav>
        </Fragment>
      ))}
    </div>
  )
}

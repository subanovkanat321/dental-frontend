import { Fragment, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'

import type { Page } from '../lib/route'
import { subHref } from '../lib/sub'
import { countLabel, countOf, isLoud, type Counts, type InnerTab, type Sub } from './nav'
import { NavCount } from './NavCount'
import { Icon } from './Icon'
import { SubIcon } from './subIcons'

/**
 * Какие подразделы раскрыты в листе (вкладки внутри видны) — выбор человека на этом устройстве: `{"patients/comeback": true}`.
 * Только ключи подразделов, без данных. Нет записи — раскрыт открытый подраздел, остальные свёрнуты.
 */
export const NAV_TABS_KEY = 'crm.navSheetTabs'

function loadOpen(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(NAV_TABS_KEY) ?? 'null')
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>)
      .filter(([k, v]) => /^[a-z]+\/[a-z0-9-]{1,40}$/.test(k) && typeof v === 'boolean')) as Record<string, boolean>
  } catch {
    return {}
  }
}

function saveOpen(open: Record<string, boolean>): void {
  try {
    localStorage.setItem(NAV_TABS_KEY, JSON.stringify(open))
  } catch {
    // приватный режим — помним, пока открыт лист
  }
}

/** Плиток в ряду (как в «Ещё» на телефоне, crm.css .more-grid): ↑/↓ в сетке — на ряд выше или ниже. */
const TILE_COLUMNS = 4

/** Вкладки подраздела и какая открыта по адресу (nav.ts innerTabInHash: undefined — не здесь, null — по умолчанию). */
export type Inner = { tabs: InnerTab[]; at: string | null | undefined }

/**
 * Лист подразделов (телефон, с 2026-11-20): открывается нажатием на раздел в нижнем меню (Пациенты, Касса, Склад).
 * Владелец: вкладки сверху обрезались посреди слова, было
 * непонятно, что там, — лучше сразу при выборе раздела предложить его подразделы.
 *
 * Лист стоит над нижним меню и меню не закрывает: нажатие на тот же раздел ещё раз закрывает лист, на другой —
 * показывает его подразделы. Порядок — всегда тот же, что во вкладках (с 2026-11-30; раньше последний открытый
 * поднимался первой строкой — владелец: «его легко пропустить, ищут ниже»): последний открытый (lib/sub помнит его и
 * после перезапуска) подсвечен на своём месте, на нём фокус. У строк — иконка, короткая подсказка и числа (как в меню). Появляется сразу, без анимации: им пользуются десятки раз в день.
 *
 * Вкладки внутри подраздела (2026-11-30, владелец: «может тут добавим возможность раскрыть подвкладки?»): у подраздела со
 * своими вкладками (nav.ts innerTabsOf — карточки «Позвать снова», вкладки пунктов «Настроек», виды «Рабочего времени»)
 * справа «⌄» — отдельная кнопка 48px; нажатие на саму строку, как и раньше, открывает подраздел. Раскрыли — под строкой
 * вкладки мелкими строками с точкой: нажали — сразу эта вкладка (#/раздел/подраздел/вкладка), лист закрывается. Открытая
 * вкладка подсвечена. Открытый подраздел раскрыт сам; что раскрыл или свернул человек — помнится на устройстве.
 *
 * Доступность: role=menu, пункты — ссылки role=menuitem (у каждого свой адрес; вкладки — тоже); открыли — фокус на подсвеченную строку,
 * ↑/↓ — по строкам, →/← — раскрыть/свернуть вкладки строки, «⌄» — кнопка с aria-expanded; Esc закрывает, фокус возвращается на кнопку, с которой открыли. «Назад» (телефон, Telegram),
 * свайп вниз и нажатие мимо — закрывают (Shell: useBack, useSwipeDown).
 */
export function NavSheet({ section, subs, active, remembered, current, counts, loud, card, onPick, onClose, innerOf, tiles = false }: {
  section: { key: Page; title: string }
  subs: Sub[]
  /** Открытый (или последний открытый) подраздел — подсвечен на своём месте */
  active: string | null
  /** Подраздел запомнен (открывали раньше), а не просто первый по порядку */
  remembered: boolean
  /** Человек уже в этом разделе */
  current: boolean
  counts: Counts
  loud?: ReadonlySet<string>
  /** Карточка листа — для свайпа вниз */
  card: RefObject<HTMLDivElement | null>
  /** Выбрали подраздел или вкладку в нём (`tab` — кусок адреса; null — вкладка по умолчанию) */
  onPick: (sub: string, tab?: string | null) => void
  onClose: () => void
  /** Вкладки внутри подраздела; нет — строки без «⌄» */
  innerOf?: (sub: string) => Inner
  /**
   * Плитками, как «Ещё» (телефон: «Пациенты», «Касса», «Склад» — 2026-12-10, владелец: «сеткой плиток, как в «Ещё»»):
   * значок, название и число у значка; группы — подзаголовками над своими плитками. Вкладок внутри подраздела нет —
   * они на самой странице. Строки — «Настройки» и «Клиника» (там пунктов много, длинные названия и вкладки внутри).
   */
  tiles?: boolean
}) {
  const [opened, setOpened] = useState(loadOpen)
  const opener = useRef<HTMLElement | null>(null)
  // Открыли или переключили раздел — запомнить кнопку, с которой открыли (Esc и выбор вернут на неё фокус), и
  // фокус на первую строку (с клавиатуры сразу Enter — последний подраздел)
  useEffect(() => {
    const at = document.activeElement
    if (at instanceof HTMLElement && !card.current?.contains(at)) opener.current = at
    const items = card.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')
    const lit = card.current?.querySelector<HTMLElement>('[role="menuitem"].first') ?? items?.[0]
    lit?.focus({ preventScroll: true })
  }, [section.key, card])
  useEffect(() => () => {
    const back = opener.current
    if (back?.isConnected) back.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])
  // Порядок — всегда тот же, что во вкладках (2026-11-30, владелец: открытый подраздел «уезжал» наверх, его не замечали и
  // искали ниже): открытый или последний открытый просто подсвечен на своём месте
  const on = subs.some((s) => s.key === active) ? active : subs[0]?.key
  const isOpen = (sub: string) => opened[`${section.key}/${sub}`] ?? sub === on
  const toggle = (sub: string, open = !isOpen(sub)) => {
    const next = { ...opened, [`${section.key}/${sub}`]: open }
    setOpened(next)
    saveOpen(next)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    // →/← на строке подраздела — раскрыть/свернуть его вкладки
    const sub = (document.activeElement as HTMLElement | null)?.dataset.sub
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && sub && innerOf?.(sub).tabs.length) {
      e.preventDefault()
      toggle(sub, e.key === 'ArrowRight')
      return
    }
    const step = tiles
      ? ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: TILE_COLUMNS, ArrowUp: -TILE_COLUMNS } as Record<string, number>)[e.key]
      : ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[e.key]
    if (!step) return
    e.preventDefault()
    const items = [...(card.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const to = at + step
    // Строки — по кругу; плитки — в пределах сетки (за край — на первую или последнюю)
    items[tiles ? Math.max(0, Math.min(items.length - 1, to)) : (to + items.length) % items.length]?.focus()
  }
  const row = (s: Sub, top: boolean) => {
    const n = countOf(counts, section.key, s.key)
    const mark = top ? (current ? 'открыт сейчас' : remembered ? 'в прошлый раз' : null) : null
    const inner = innerOf?.(s.key)
    const tabs = inner?.tabs ?? []
    const open = tabs.length > 0 && isOpen(s.key)
    // Открытая вкладка: из адреса; без куска после подраздела — первая (по умолчанию)
    const lit = inner?.at === undefined ? undefined : inner.at === null ? tabs[0] : tabs.find((t) => t.slug === inner.at)
    const cls = ['nav-sheet-row', top && 'first', tabs.length > 0 && 'has-tabs', open && 'open'].filter(Boolean).join(' ')
    return (
      <div key={s.key} className={cls} role="none">
        <a role="menuitem" className={top ? 'nav-sheet-item first' : 'nav-sheet-item'} href={subHref(section.key, s.key)} data-sub={s.key}
          aria-current={top && current ? 'page' : undefined}
          aria-label={[n ? countLabel(section.key, s.key, s.title, n) : s.title, mark].filter(Boolean).join(' · ')}
          onClick={(e) => { e.preventDefault(); onPick(s.key) }}>
          <SubIcon page={section.key} sub={s.key} />
          <span className="nav-sheet-text">
            <span className="nav-sheet-title">{s.title}</span>
            {/* Подсказка — всегда своя (2026-12-09, владелец: «Открыт сейчас» вместо описания непонятно): открытый отмечен
                заливкой и ✓, «открыт сейчас» — только для читалок экрана (aria-label) */}
            {s.hint && <span className="nav-sheet-hint">{s.hint}</span>}
          </span>
          <NavCount n={n} loud={isLoud(loud, section.key, s.key)} />
          {top && <span className="nav-sheet-check" aria-hidden="true">✓</span>}
        </a>
        {tabs.length > 0 && (
          <button type="button" className="nav-sheet-expand" aria-expanded={open} aria-label={`Показать вкладки: ${s.title}`}
            aria-controls={`nav-tabs-${section.key}-${s.key}`} onClick={() => toggle(s.key)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        )}
        {open && (
          <div className="nav-sheet-tabs" id={`nav-tabs-${section.key}-${s.key}`} role="group" aria-label={`Вкладки: ${s.title}`}>
            {tabs.map((t) => {
              const here = t === lit
              return (
                <a key={t.key} role="menuitem" className={here ? 'nav-sheet-tab on' : 'nav-sheet-tab'}
                  href={`${subHref(section.key, s.key)}${t.slug ? `/${t.slug}` : ''}`}
                  aria-current={here ? 'page' : undefined}
                  onClick={(e) => { e.preventDefault(); onPick(s.key, t.slug) }}>
                  <span className="nav-sheet-dot" aria-hidden="true" />
                  <span className="nav-sheet-tab-title">{t.title}</span>
                  {here && <span className="nav-sheet-tab-check" aria-hidden="true">✓</span>}
                </a>
              )
            })}
          </div>
        )}
      </div>
    )
  }
  const tile = (s: Sub, top: boolean) => {
    const n = countOf(counts, section.key, s.key)
    const mark = top ? (current ? 'открыт сейчас' : remembered ? 'в прошлый раз' : null) : null
    return (
      <li key={s.key} role="none">
        <a role="menuitem" className={top ? 'more-tile nav-tile first' : 'more-tile nav-tile'} href={subHref(section.key, s.key)} data-sub={s.key}
          aria-current={top && current ? 'page' : undefined} title={s.hint}
          aria-label={[n ? countLabel(section.key, s.key, s.title, n) : s.title, mark].filter(Boolean).join(' · ')}
          onClick={(e) => { e.preventDefault(); onPick(s.key) }}>
          <span className="more-tile-ico">
            <SubIcon page={section.key} sub={s.key} />
            <NavCount badge n={n} loud={isLoud(loud, section.key, s.key)} />
          </span>
          <span className="more-tile-title">{s.title}</span>
        </a>
      </li>
    )
  }
  // Плитки — группами: подзаголовок группы и свою сетку под ним (у «Кассы» и «Склада» групп нет — одна сетка)
  const groups: { group?: string; subs: Sub[] }[] = []
  for (const s of subs) {
    const last = groups[groups.length - 1]
    if (last && last.group === s.group) last.subs.push(s)
    else groups.push({ group: s.group, subs: [s] })
  }
  return (
    <div className="more-sheet nav-sheet" onClick={onClose}>
      <div ref={card} className={tiles ? 'more-card nav-sheet-card nav-tiles-card' : 'more-card nav-sheet-card'} role="menu" data-nav-sheet="" aria-label={`Подразделы: ${section.title}`}
        onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="sub-sheet-head" role="presentation">
          <span className="sub-bar-ico" style={{ color: `var(--ico-${section.key})` }}><Icon name={section.key} /></span><h2>{section.title}</h2>
          <button type="button" className="sub-sheet-close" aria-label="Закрыть" onClick={onClose}>✕</button>
        </div>
        {tiles ? groups.map((g) => (
          <Fragment key={g.group ?? g.subs[0]!.key}>
            {g.group && <p className="nav-group" role="presentation">{g.group}</p>}
            <ul className="more-grid nav-tiles" role="none" style={{ '--nav-tile': `var(--ico-${section.key})` } as CSSProperties}>
              {g.subs.map((s) => tile(s, s.key === on))}
            </ul>
          </Fragment>
        )) : subs.map((s, i) => (
          <Fragment key={s.key}>
            {s.group && s.group !== subs[i - 1]?.group && <p className="nav-group" role="presentation">{s.group}</p>}
            {row(s, s.key === on)}
          </Fragment>
        ))}
        {/* Запас в конце прокрутки — высота нижнего меню (2026-12-09: последние строки уходили под плавающее меню). Отдельным
            блоком, а не padding-bottom: у прокручиваемого grid Safari нижний отступ не всегда докручивает */}
        <div className="nav-sheet-end" aria-hidden="true" />
      </div>
    </div>
  )
}

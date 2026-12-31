import { useEffect, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { LabOrb } from './LabAskButton'
import { LabBellLink } from './LabBell'
import { useLab, type Rights } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'
import { moreText } from './labMoreTexts'
import type { AboutTab } from './labAbout'
import type { LabPageName } from './labRoute'
import { useFullView } from '../../lib/fullView'
import { LOGO } from '../../lib/logo'
import { matches } from '../../lib/useMedia'

export type NavItem = {
  page: Exclude<LabPageName, 'more' | 'reports' | 'wall' | 'bell' | AboutTab>; tone: string; label: string
  /** Короче — для узкого нижнего меню телефона. */
  short?: string
  badge?: number; bad?: boolean
  /** «Помощь» и «Я» — внизу меню, как у клиник */
  foot?: boolean
}

const HREF: Record<NavItem['page'], string> = { about: '#/about', community: '#/community', help: '#/help', home: '#/', orders: '#/orders', clinics: '#/clinics', money: '#/money', stock: '#/stock', tools: '#/tools', mine: '#/mine', earned: '#/earned', settings: '#/settings' }

const ICON = (page: NavItem['page']): LabIconName => page === 'community' ? 'chat' : page === 'tools' ? 'scale' : page === 'about' ? 'lab' : page === 'settings' ? 'user' : page

/** Разделы, что видны внизу на телефоне, — каждый день: заказы и касса, как у клиник; касса закрыта — клиники. Остальные — в «Ещё». */
export const MAIN = (lab: boolean, can: Rights): readonly string[] => lab ? ['home', 'orders', can.money ? 'money' : 'clinics'] : ['mine', 'earned', 'community']

function Badge({ item }: { item: NavItem }) {
  return item.badge ? <span className={item.bad ? 'lab-badge is-bad' : 'lab-badge'}>{item.badge > 99 ? '99+' : item.badge}</span> : null
}

/** Ноутбук: пока сам не выбрал — меню значками, как у клиник (layout/Shell): заказам нужнее ширина. */
const NARROW_BY_DEFAULT = '(min-width: 1000px) and (max-width: 1366px)'

/** «[» в поле ввода — просто символ, а не команда. */
const TYPING = 'input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"], [role="listbox"]'

/**
 * Меню слева — компьютер: те же цветные плитки, что в меню клиники. Сворачивается до значков (2026-12-30, владелец: «где
 * свернуть вкладки для лаба в ноуте?») — кнопкой у названия или клавишей «[», как у клиник; выбор запоминается на этом
 * устройстве. Подписи свёрнутого меню — подсказкой справа: само меню прокручивается, поэтому подсказка — поверх страницы.
 */
export function LabNav({ items, page, name, about, add }: { items: NavItem[]; page: LabPageName | 'about'; name: string; about: string; add?: string }) {
  const { tr, lang } = useLab()
  const t = moreText(lang)
  const [narrow, toggleNarrow] = useFullView('lab-menu', () => matches(NARROW_BY_DEFAULT))
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (e.target instanceof Element && e.target.closest(TYPING)) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      e.preventDefault()
      setTip(null)
      toggleNarrow()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [toggleNarrow])
  const show = (text: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setTip({ text, top: r.top + r.height / 2, left: r.right + 10 })
  }
  const hide = () => setTip(null)
  const tipOn = (text: string) => narrow ? {
    onMouseEnter: (e: MouseEvent<HTMLElement>) => show(text, e.currentTarget), onMouseLeave: hide,
    onFocus: (e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) show(text, e.currentTarget) }, onBlur: hide,
  } : {}
  const toggleName = t(narrow ? 'menuOpen' : 'menuClose')
  return (
    <aside className={narrow ? 'lab-side is-narrow' : 'lab-side'}>
      <a className="lab-brand" href="#/" {...tipOn(name)}><img src={LOGO} alt="" width="40" height="40" /><span><strong>{name}</strong><small>{about}</small></span></a>
      <div className="lab-side-tools">
        <LabBellLink />
        <button type="button" className="lab-fold" aria-expanded={!narrow} aria-label={toggleName} aria-keyshortcuts="[" title={narrow ? undefined : `${toggleName} · [`}
          onClick={() => { hide(); toggleNarrow() }} {...tipOn(`${toggleName} · [`)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15" /><path d={narrow ? 'M13.5 10l2 2-2 2' : 'M16 10l-2 2 2 2'} />
          </svg>
        </button>
      </div>
      {add && <a className="btn primary" href="#/orders/new" {...tipOn(add)}><LabIcon name="plus" size={18} /><span className="lab-nav-name">{add}</span></a>}
      <nav aria-label={tr('menu')}>
        {items.map((item) => (
          <a key={item.page} className={`lab-nav tone-${item.tone}${item.foot ? ' is-foot' : ''}`} href={HREF[item.page]} aria-current={item.page === page ? 'page' : undefined} onClick={hide} {...tipOn(item.label)}>
            <span className="lab-nav-ico"><LabIcon name={ICON(item.page)} size={18} /></span><span className="lab-nav-name">{item.label}</span>{' '}<Badge item={item} />
          </a>
        ))}
      </nav>
      {tip && narrow && createPortal(<div className="lab-navtip" role="tooltip" style={{ top: tip.top, left: tip.left }}>{tip.text}</div>, document.body)}
    </aside>
  )
}

/** Нижнее меню — телефон, как у клиник: главные разделы, посередине Альтрон, остальное — в «Ещё». «＋» и колокольчик — в шапке. */
export function LabTabs({ items, page, badge }: { items: NavItem[]; page: LabPageName | 'about'; badge: boolean }) {
  const { tr, lab, can } = useLab()
  const main = MAIN(lab, can)
  const shown = items.filter((i) => main.includes(i.page))
  const tab = (href: string, icon: LabIconName, label: string, on: boolean, mark?: ReactNode) => (
    <a key={href} className="lab-tab" href={href} aria-current={on ? 'page' : undefined}><span className="lab-tab-ico"><LabIcon name={icon} size={24} />{mark}</span>{' '}{label}</a>
  )
  const cell = (i: NavItem) => tab(HREF[i.page], ICON(i.page), i.short ?? i.label, i.page === page, <Badge item={i} />)
  const rest = items.filter((i) => !main.includes(i.page) && i.page !== 'home')
  return (
    <nav className="lab-tabbar" aria-label={tr('menu')}>
      {shown.slice(0, 2).map(cell)}
      <LabOrb />
      {shown.slice(2).map(cell)}
      {tab('#/more', 'more', tr('more'), page === 'more' || rest.some((i) => i.page === page), badge ? <span className="lab-dot" /> : undefined)}
    </nav>
  )
}

export function LabNavTiles({ items }: { items: NavItem[] }) {
  return (
    <nav className="lab-tiles">
      {items.map((i) => (
        <a key={i.page} className={`lab-navtile tone-${i.tone}`} href={HREF[i.page]}><span className="lab-nav-ico"><LabIcon name={ICON(i.page)} size={26} /></span>{i.label}{' '}<Badge item={i} /></a>
      ))}
    </nav>
  )
}

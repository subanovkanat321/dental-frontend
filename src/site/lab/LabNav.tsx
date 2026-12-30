import type { ReactNode } from 'react'

import { LabOrb } from './LabAskButton'
import { LabBellLink } from './LabBell'
import { useLab } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'
import type { LabPageName } from './labRoute'
import { LOGO } from '../../lib/logo'

export type NavItem = { page: Exclude<LabPageName, 'more' | 'reports' | 'wall' | 'bell'>; tone: string; label: string; /** Короче — для узкого нижнего меню телефона. */ short?: string; badge?: number; bad?: boolean }

const HREF: Record<LabPageName, string> = { community: '#/community', bell: '#/bell', help: '#/help', home: '#/', orders: '#/orders', clinics: '#/clinics', team: '#/team', money: '#/money', reports: '#/reports', stock: '#/stock', tools: '#/tools', wall: '#/wall', prices: '#/prices', page: '#/page', mine: '#/mine', earned: '#/earned', settings: '#/settings', more: '#/more' }

const ICON = (page: NavItem['page']): LabIconName => page === 'community' ? 'chat' : page === 'tools' ? 'scale' : page

/** Разделы, что видны внизу на телефоне: остальные — в «Ещё». */
export const MAIN = (lab: boolean): readonly string[] => lab ? ['home', 'orders', 'community'] : ['mine', 'earned', 'community']

function Badge({ item }: { item: NavItem }) {
  return item.badge ? <span className={item.bad ? 'lab-badge is-bad' : 'lab-badge'}>{item.badge > 99 ? '99+' : item.badge}</span> : null
}

/** Меню слева — компьютер: те же цветные плитки, что в меню клиники. */
export function LabNav({ items, page, name, about, add }: { items: NavItem[]; page: LabPageName; name: string; about: string; add?: string }) {
  const { tr } = useLab()
  return (
    <aside className="lab-side">
      <a className="lab-brand" href="#/"><img src={LOGO} alt="" width="40" height="40" /><span><strong>{name}</strong><small>{about}</small></span></a>
      <LabBellLink />
      {add && <a className="btn primary" href="#/orders/new"><LabIcon name="plus" size={18} />{add}</a>}
      <nav aria-label={tr('menu')}>
        {items.map((item) => (
          <a key={item.page} className={`lab-nav tone-${item.tone}`} href={HREF[item.page]} aria-current={item.page === page ? 'page' : undefined}>
            <span className="lab-nav-ico"><LabIcon name={ICON(item.page)} size={18} /></span><span className="lab-nav-name">{item.label}</span>{' '}<Badge item={item} />
          </a>
        ))}
      </nav>
    </aside>
  )
}

/** Нижнее меню — телефон, как у клиник: главные разделы, посередине Альтрон, остальное — в «Ещё». «＋» и колокольчик — в шапке. */
export function LabTabs({ items, page, badge }: { items: NavItem[]; page: LabPageName; badge: boolean }) {
  const { tr, lab } = useLab()
  const main = MAIN(lab)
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

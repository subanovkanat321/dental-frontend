import type { ReactNode } from 'react'

import { useLab } from './labContext'
import { LabIcon, type LabIconName } from './LabIcon'
import type { LabPageName } from './labRoute'

export type NavItem = { page: Exclude<LabPageName, 'more'>; tone: string; label: string; badge?: number; bad?: boolean }

const HREF: Record<LabPageName, string> = { home: '#/', orders: '#/orders', clinics: '#/clinics', team: '#/team', money: '#/money', prices: '#/prices', page: '#/page', mine: '#/mine', earned: '#/earned', settings: '#/settings', more: '#/more' }
const logo = `${import.meta.env.BASE_URL}tishka-icon.svg`

function Badge({ item }: { item: NavItem }) {
  return item.badge ? <span className={item.bad ? 'lab-badge is-bad' : 'lab-badge'}>{item.badge > 99 ? '99+' : item.badge}</span> : null
}

/** Меню слева — компьютер: те же цветные плитки, что в меню клиники. */
export function LabNav({ items, page, name, about, add, lang, onLogout }: { items: NavItem[]; page: LabPageName; name: string; about: string; add?: string; lang: ReactNode; onLogout: () => void }) {
  const { tr } = useLab()
  return (
    <aside className="lab-side">
      <a className="lab-brand" href="#/"><img src={logo} alt="" width="40" height="40" /><span><strong>{name}</strong><small>{about}</small></span></a>
      {add && <a className="btn primary" href="#/orders/new"><LabIcon name="plus" size={18} />{add}</a>}
      <nav aria-label={tr('menu')}>
        {items.map((item) => (
          <a key={item.page} className={`lab-nav tone-${item.tone}`} href={HREF[item.page]} aria-current={item.page === page ? 'page' : undefined}>
            <span className="lab-nav-ico"><LabIcon name={item.page} size={18} /></span><span className="lab-nav-name">{item.label}</span>{' '}<Badge item={item} />
          </a>
        ))}
      </nav>
      <div className="lab-side-foot">
        {lang}
        <button type="button" className="lab-side-out" onClick={onLogout}><LabIcon name="out" size={18} />{tr('logout')}</button>
      </div>
    </aside>
  )
}

/** Нижнее меню — телефон: четыре раздела и «＋» посередине; остальное — в «Ещё». */
export function LabTabs({ items, page, add, badge }: { items: NavItem[]; page: LabPageName; add: boolean; badge: boolean }) {
  const { tr, lab } = useLab()
  const main = lab ? ['home', 'orders', 'clinics'] : ['mine', 'earned']
  const shown = items.filter((i) => main.includes(i.page))
  const tab = (href: string, icon: LabIconName, label: string, on: boolean, mark?: ReactNode) => (
    <a key={href} className="lab-tab" href={href} aria-current={on ? 'page' : undefined}><span className="lab-tab-ico"><LabIcon name={icon} size={24} />{mark}</span>{' '}{label}</a>
  )
  const cut = add ? 2 : shown.length
  const cell = (i: NavItem) => tab(HREF[i.page], i.page, i.label, i.page === page, <Badge item={i} />)
  const rest = !shown.some((i) => i.page === page)
  return (
    <nav className="lab-tabbar" aria-label={tr('menu')}>
      {!lab && add && tab('#/', 'home', tr('home'), page === 'home')}
      {shown.slice(0, cut).map(cell)}
      {add && <a className="lab-tab-add" href="#/orders/new" aria-label={tr('add')}><LabIcon name="plus" size={26} /></a>}
      {shown.slice(cut).map(cell)}
      {tab('#/more', 'more', tr('more'), page === 'more' || (rest && page !== 'home'), badge ? <span className="lab-dot" /> : undefined)}
    </nav>
  )
}

export function LabNavTiles({ items }: { items: NavItem[] }) {
  return (
    <nav className="lab-tiles">
      {items.map((i) => (
        <a key={i.page} className={`lab-navtile tone-${i.tone}`} href={HREF[i.page]}><span className="lab-nav-ico"><LabIcon name={i.page} size={26} /></span>{i.label}{' '}<Badge item={i} /></a>
      ))}
    </nav>
  )
}

import { somText } from '../../lib/time'
import { LangSwitch } from '../LangSwitch'
import type { LinkLang } from '../linkPage'
import { useLab } from './labContext'
import { making } from './labData'
import { LabIcon } from './LabIcon'
import { LabNavTiles, type NavItem } from './LabNav'
import { LabPage } from './LabUi'

/** «Ещё» на телефоне: чей кабинет, три числа и все разделы плитками. */
export function LabMore({ items, name, phone, onLogout, onLang }: { items: NavItem[]; name: string; phone: string; onLogout: () => void; onLang: (lang: LinkLang) => void }) {
  const { lang, tr, works, data, lab } = useLab()
  return (
    <LabPage title={tr('more')}>
      <a className="lab-card lab-profile" href="#/settings">
        <span className="lab-avatar">{initials(name)}</span>
        <span className="lab-profile-text"><strong>{name}</strong><span className="num">{phone}</span></span>
        <LabIcon name="next" />
      </a>
      {lab && (
        <div className="lab-card lab-sums">
          <span><strong className="num">{works.filter(making).length}</strong>{tr('tileWorking')}</span>
          <span><strong className="num">{works.filter((w) => w.stage === 'DONE').length}</strong>{tr('tileReady')}</span>
          <span><strong className="num">{somText(data.own.money.dueSom)}</strong>{tr('tileOwed')}</span>
        </div>
      )}
      <LabNavTiles items={items.filter((i) => lab ? !['home', 'orders', 'clinics'].includes(i.page) : i.page !== 'mine' && i.page !== 'earned')} />
      <div className="lab-card lab-more-foot">
        <LangSwitch lang={lang} onChange={(l) => onLang(l as LinkLang)} />
        <button type="button" className="btn" onClick={onLogout}><LabIcon name="out" size={18} />{tr('logout')}</button>
      </div>
    </LabPage>
  )
}

/** «Дент-Арт Проба» → «ДП». */
function initials(name: string): string {
  const words = name.split(/[\s«»"-]+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words.at(-1)![0]! : '')).toUpperCase()
}

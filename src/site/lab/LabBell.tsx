import { useMemo } from 'react'

import { bellCount, noticesOf } from './labBell'
import { useLab } from './labContext'
import { LabIcon } from './LabIcon'
import { moreText } from './labMoreTexts'
import { LabEmpty, LabPage } from './LabUi'
import { WorkRow } from './LabWorks'

const SHOWN = 3

function useNotices() {
  const { data, works, channels, today, lab } = useLab()
  return useMemo(() => noticesOf(data, works, channels, today, lab), [data, works, channels, today, lab])
}

/** Колокольчик: на телефоне — в шапке экрана, на компьютере — рядом с названием лаборатории. */
export function LabBellLink() {
  const { lang } = useLab()
  const t = moreText(lang)
  const n = bellCount(useNotices())
  return <a className="lab-bell" href="#/bell" aria-label={n > 0 ? t('bellN', { n }) : t('bell')}><LabIcon name="bell" size={22} />{n > 0 && <span className="lab-badge is-bad" aria-hidden="true">{n > 99 ? '99+' : n}</span>}</a>
}

/** «Уведомления»: по одной карточке на дело, под ней — сами заказы. */
export function LabBell() {
  const { lang, tr } = useLab()
  const t = moreText(lang)
  const list = useNotices()
  return (
    <LabPage title={t('bell')} sub={t('bellSub')}>
      {list.length === 0 && <LabEmpty icon="bell" title={t('bellEmpty')} hint={t('bellEmptyHint')} />}
      <div className="lab-notices">
        {list.map((x) => (
          <section key={x.key} className={`lab-card tone-${x.tone}`}>
            <a className="lab-notice" href={x.href}><span className="lab-nav-ico"><LabIcon name={x.icon} size={20} /></span><strong>{t(x.key)}</strong><span className={x.bad ? 'lab-badge is-bad' : 'lab-badge'}>{x.n}</span><LabIcon name="next" size={18} /></a>
            {x.works && <ul>{x.works.slice(0, SHOWN).map((w) => <WorkRow key={w.key} work={w} />)}</ul>}
            {x.works && x.works.length > SHOWN && <a className="lab-more" href={x.href}>{tr('allOrders')}<LabIcon name="next" size={16} /></a>}
          </section>
        ))}
      </div>
    </LabPage>
  )
}

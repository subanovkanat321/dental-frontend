import type { ReactNode } from 'react'

import { aboutTabs, type AboutTab } from './labAbout'
import { useLab } from './labContext'
import { LabPage } from './LabUi'

/**
 * «О лаборатории» (2026-12-31, владелец: «почему нету вкладки о лаборатории, где там персонал, сайт и т. д.») — как «Клиника» у
 * клиник: один раздел меню, внутри вкладки «Сайт», «Персонал», «Прайс». Число у «Персонала» — техники просят согласовать цену.
 */
export function LabAboutPage({ at, sub, actions, children }: { at: AboutTab; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const { tr, can, data } = useLab()
  const tabs = aboutTabs(can)
  const label = { page: tr('myPage'), team: tr('team'), prices: tr('prices') }
  const proposed = data.techs.reduce((n, t) => n + t.proposed, 0)
  return (
    <LabPage title={tr('aboutLab')} tab={`${label[at]} — Tish`} sub={sub} actions={actions} tabs={tabs.length > 1 && (
      <nav className="lab-switch lab-subtabs" aria-label={tr('aboutLab')}>
        {tabs.map((p) => <a key={p} href={`#/${p}`} aria-current={p === at ? 'page' : undefined}>{label[p]}{p === 'team' && proposed > 0 && <span className="lab-badge is-bad">{proposed}</span>}</a>)}
      </nav>
    )}>{children}</LabPage>
  )
}

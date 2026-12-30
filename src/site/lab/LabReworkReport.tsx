import type { Schemas } from '../../api/client'
import { Capsule } from '../../layout/Capsule'
import { somText } from '../../lib/time'
import { linkDayText } from '../linkPage'
import { useLab } from './labContext'
import { reworkText } from './labReworkTexts'
import { ownOrderHref, tishOrderHref } from './labRoute'
import { LabCard } from './LabUi'

/** «Почему переделывают»: причины по частоте, под каждой — её заказы. Возвратов не было — карточки нет. */
export function LabReworkReport({ summary: s }: { summary: Schemas['LabReworkViewsSummary'] }) {
  const { lang } = useLab()
  const t = reworkText(lang)
  if (s.count === 0) return null
  const most = Math.max(...s.reasons.map((r) => r.orders.length))
  return (
    <LabCard title={t('report')} count={s.count} className="is-reworks">
      <div className="lab-whys"><dl className="lab-facts">
        <div><dt>{t('returned')}{s.before > 0 && <small className="hint">{t('was', { n: s.before })}</small>}</dt><dd className="num">{s.count}</dd></div>
        <div><dt>{t('faults')}</dt><dd className="num">{s.lab} / {s.clinic}</dd></div>
        <div><dt>{t('cost')}</dt><dd className="num">{somText(s.costSom)}</dd></div>
        {s.chargedSom > 0 && <div><dt>{t('paid')}</dt><dd className="num">{somText(s.chargedSom)}</dd></div>}
      </dl>
      <div>{s.reasons.map((r) => (
        <details key={r.reason ?? 'none'} className="lab-why">
          <summary><span>{t(r.reason ?? 'none')}</span><b className="num">{r.orders.length}</b>
            <Capsule size="sm" percent={(r.orders.length / most) * 100} now={r.orders.length} max={s.count} tone={r.reason ? 'accent' : 'behind'} label={t(r.reason ?? 'none')} /></summary>
          {!r.reason && <p className="hint small">{t('unnamed')}</p>}
          <ul>{r.orders.map((o) => (
            <li key={`${o.id ?? 't'}-${o.number}-${o.on}`}><a href={o.id != null ? ownOrderHref(o.id) : tishOrderHref(o.labId!, o.number)}>№ {o.number}</a>
              <span>{linkDayText(lang, o.on)} · {o.clinic}{o.fault && ` · ${t(o.fault === 'LAB' ? 'byLab' : 'byClinic')}`}</span>{o.costSom > 0 && <b className="num">{somText(o.costSom)}</b>}</li>
          ))}</ul>
        </details>
      ))}</div></div>
    </LabCard>
  )
}

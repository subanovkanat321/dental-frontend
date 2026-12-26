import type { Schemas } from '../../api/client'
import { dateOf, timeOf } from '../../lib/time'
import { LabIcon } from './LabIcon'
import { orderText } from './labOrderTexts'
import { linkDayText as dayText, type LinkLang } from '../linkPage'

/** Что делать по наряду: переделка, работы, зубы, цвет, срок, примерка и комментарий клиники — лаборатории и её технику. */
export function LabWork({ page, lang }: { page: Schemas['LabLinkViewsPage']; lang: LinkLang }) {
  const tr = orderText(lang)
  const works = page.works ?? []
  const row = (label: string, value: string | null | undefined) => value
    ? <p className="lab-order-row"><span className="hint">{label}:</span> <strong>{value}</strong></p>
    : null
  return (
    <>
      {page.rework && (
        <section className="supplier-card supplier-closed" role="status">
          <h2><LabIcon name="comeback" /> {tr('rework')}</h2>
          {page.reworkReason && <p className="supplier-comment">{page.reworkReason}</p>}
        </section>
      )}
      <section className="supplier-card" aria-labelledby="lab-work">
        {/* Несколько работ в наряде (V339) — списком: у каждой зубы, количество, материал, цвет */}
        <h2 id="lab-work">{works.length > 1 ? `${tr('works')}: ${works.length}` : `${tr('work')}: ${page.work}`}</h2>
        {row(tr('patient'), page.patientCode && `${page.patientCode}${page.patientHint ? ` · ${page.patientHint}` : ''}`)}
        {works.length > 1 ? (
          <ol className="lab-order-works">
            {works.map((w, i) => (
              <li key={i}>
                <strong>{w.work}</strong>
                <span>{tr('teeth')}: {w.teeth ?? tr('wholeJaw')}</span>
                {w.quantity != null && <span>{tr('quantity')}: {w.quantity} {tr('pcs')}</span>}
                {w.material && <span>{tr('material')}: {w.material}</span>}
                {w.shade && <span>{tr('shade')}: {w.shade}</span>}
              </li>
            ))}
          </ol>
        ) : (
          <>
            {row(tr('teeth'), page.teeth ?? tr('wholeJaw'))}
            {row(tr('quantity'), works[0]?.quantity != null ? `${works[0].quantity} ${tr('pcs')}` : null)}
            {row(tr('material'), page.material)}
            {row(tr('shade'), page.shade)}
          </>
        )}
        {row(tr('due'), page.dueOn && dayText(lang, page.dueOn))}
        {page.fittings.map((f) => (
          <p key={f} className="lab-order-row"><span className="hint">{tr('fitting')}:</span> <strong>{dayText(lang, dateOf(f))}, {timeOf(f)}</strong></p>
        ))}
        <p className="hint small">{tr('privacy')}</p>
      </section>

      {page.note && (
        <section className="supplier-card supplier-note" aria-label={tr('clinicNote')}>
          <h2>{tr('clinicNote')}</h2>
          <p>{page.note}</p>
        </section>
      )}
    </>
  )
}

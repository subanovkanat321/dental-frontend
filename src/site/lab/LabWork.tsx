import type { Schemas } from '../../api/client'
import { dateOf, timeOf } from '../../lib/time'
import { linkDayText as dayText, type LinkLang } from '../linkPage'
import { orderText } from './labOrderTexts'
import { dueText } from './labOwnTexts'
import { LabTeethViews } from './LabTeethViews'
import { LabCard } from './LabUi'

/**
 * Что делать по наряду: переделка, работы, зубы, цвет, срок, примерка и комментарий клиники — лаборатории и её технику. mine — какая
 * из работ досталась технику: она выделена, и на картинках только её зубы.
 */
export function LabWork({ page, lang, mine }: { page: Schemas['LabLinkViewsPage']; lang: LinkLang; mine?: number }) {
  const tr = orderText(lang)
  const works = page.works ?? []
  const drawn = mine != null ? works.filter((_, i) => i === mine) : works.length > 1 ? works : [{ work: page.work ?? '', teeth: page.teeth, material: page.material, shade: page.shade }]
  const row = (label: string, value: string | null | undefined) => value
    ? <p className="lab-order-row"><span className="hint">{label}:</span> <strong>{value}</strong></p>
    : null
  return (
    <>
      {page.rework && (
        <LabCard title={tr('rework')} className="is-bad">{page.reworkReason && <p className="lab-comment">{page.reworkReason}</p>}</LabCard>
      )}
      {/* Несколько работ в наряде (V339) — списком: у каждой зубы, количество, материал, цвет */}
      <LabCard title={works.length > 1 ? `${tr('works')}: ${works.length}` : `${tr('work')}: ${page.work}`}>
        <div className="lab-jobbody">
          <div className="lab-jobtext">
            {row(tr('patient'), page.patientCode && `${page.patientCode}${page.patientHint ? ` · ${page.patientHint}` : ''}`)}
            {works.length > 1 ? (
              <ol className="lab-order-works">
                {works.map((w, i) => (
                  <li key={i} aria-current={i === mine || undefined}>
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
            {row(tr('due'), page.dueOn && dueText(lang, page.dueOn, page.dueAt))}
            {page.fittings.map((f) => (
              <p key={f} className="lab-order-row"><span className="hint">{tr('fitting')}:</span> <strong>{dayText(lang, dateOf(f))}, {timeOf(f)}</strong></p>
            ))}
          </div>
          <LabTeethViews lang={lang} works={drawn} />
        </div>
        <p className="hint small">{tr('privacy')}</p>
      </LabCard>
      {page.note && <LabCard title={tr('clinicNote')}><p className="lab-comment">{page.note}</p></LabCard>}
    </>
  )
}

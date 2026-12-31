import type { Schemas } from '../../api/client'
import type { LinkLang } from '../linkPage'
import { appText } from './labAppTexts'
import { dueText, hasBreakdown, ownText, workSum } from './labOwnTexts'
import { LabTeethViews } from './LabTeethViews'
import { LabCard } from './LabUi'

type Fact = [string, string | null | undefined]
type Job = Pick<Schemas['LabTeamViewsOwnWork'], 'works' | 'mark' | 'dueOn' | 'dueAt' | 'note' | 'rework'>

/**
 * Работа своего заказа — одинаково у руководителя и у техника: что делаем, зубы цифрами и в разном виде, цвет, метка и комментарий. Цены
 * сервер присылает только руководителю — у техника расчёта не будет. more — строки только для руководителя; mine — какая из работ
 * досталась технику: она выделена, и на картинках только её зубы.
 */
export function LabOwnWork({ lang, job, more = [], mine }: { lang: LinkLang; job: Job; more?: Fact[]; mine?: number }) {
  const own = ownText(lang)
  const several = job.works.length > 1
  const first = job.works[0]!
  const again = job.rework && <em className="lab-rework">{own('reworked')}</em>
  /** Без зубов количество видно только здесь: «Капа — 2»; с ценой оно уже в расчёте. */
  const quantity = (w: typeof first) => !w.teeth && w.unitSom == null && (w.units ?? 1) > 1 ? String(w.units) : null
  const facts: Fact[] = [
    ...(several ? [] : [[own('teeth'), first.teeth], [own('shade'), first.shade], [own('qty'), quantity(first)], [own('calc'), hasBreakdown(job.works) ? workSum(first) : null]] as Fact[]),
    [own('mark'), job.mark], [own('dueLabel'), job.dueOn && dueText(lang, job.dueOn, job.dueAt)], ...more,
  ]
  return (
    <LabCard title={several ? own('worksN', { n: job.works.length }) : appText(lang)('details')}>
      <div className="lab-jobbody">
        <div className="lab-jobtext">
          {!several && <p className="lab-worktitle">{first.work}{again}</p>}
          {several && again && <p>{again}</p>}
          {job.note && <div className="lab-jobnote"><small>{own('note')}</small><p className="lab-comment">{job.note}</p></div>}
          {several && (
            <ol className="lab-order-works">
              {job.works.map((w, i) => (
                <li key={i} aria-current={i === mine || undefined}>
                  <strong>{w.work}</strong>
                  {([[own('teeth'), w.teeth], [own('shade'), w.shade], [own('qty'), quantity(w)]] as Fact[]).map(([k, v]) => v && <span key={k}>{k}: {v}</span>)}
                  {workSum(w) && <span className="num">{workSum(w)}</span>}
                </li>
              ))}
            </ol>
          )}
          <dl className="lab-facts is-grid">{facts.filter((x) => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
        <LabTeethViews lang={lang} works={job.works.filter((_, i) => mine == null || i === mine)} />
      </div>
    </LabCard>
  )
}

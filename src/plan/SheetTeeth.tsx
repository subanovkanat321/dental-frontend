import type { Schemas } from '../api/client'
import { dentitionOf } from '../medical/dentition'
import { PLAN_KINDS } from '../medical/planKinds'
import { KindIcon } from '../medical/PlanWorkLegend'
import { ToothGlyph } from '../medical/ToothGlyph'
import type { ToothState } from '../medical/toothStates'
import { ToothChange } from '../medical/ToothChange'
import { translator } from '../patient/i18n'
import { planWorkTexts } from '../patient/planWork'
import { alikeCards, storyOf } from '../print/planCards'
import { PlanPanoChart } from '../print/PlanPanoChart'
import { fill, shownVariant, workOf, type PlanSheet } from './sheet'

/**
 * Зубы листа: рисунок, где номер зуба — цветом работы, и рядом — что с какими зубами делаем. План на один-два зуба оставляет место —
 * там «сейчас → после». Вариантов несколько — рисунок по тому, который рекомендует врач (иначе по первому), и это подписано.
 */
export function SheetTeeth({ patient, sheet, teeth, steps }: {
  patient: Schemas['PatientView']; sheet: PlanSheet; teeth: Schemas['ToothView'][]; steps: Schemas['TreatmentStepView'][]
}) {
  const t = translator(sheet.lang === 'KY' ? 'ky' : 'ru')
  const variant = shownVariant(sheet)
  const work = workOf(variant?.groups ?? sheet.groups)
  const texts = planWorkTexts(t)
  const kinds = PLAN_KINDS.map((kind) => ({ kind, numbers: [...work].filter(([, w]) => w.plan.includes(kind)).map(([n]) => n).sort((a, b) => a - b) }))
    .filter((k) => k.numbers.length > 0)
  // Состояния объясняем только у зубов, нарисованных «как есть»: зуб плана нарисован по лечению
  const states = [...new Set(teeth.filter((x) => !work.has(x.number)).map((x) => x.state).filter((s): s is ToothState => !!s && s !== 'HEALTHY'))]
  const now = new Map(teeth.map((x) => [x.number, x]))
  const cards = alikeCards(steps.filter((s) => !s.doneAt && s.tooth != null), now, false, false)
  return (
    <section className="ps-teeth" aria-label={t('planChart')}>
      <PlanPanoChart dentition={dentitionOf(patient)} teeth={teeth} work={work} t={t} />
      <div className="ps-teeth-side">
        {variant && <p className="ps-dim">{fill(sheet.labels.picture, variant.label)}</p>}
        <ul className="ps-legend">
          {kinds.map(({ kind, numbers }) => (
            <li key={kind} data-kind={kind}>
              <KindIcon kind={kind} /><b>{texts[kind]}</b>{numbers.map((n) => <span key={n} className="ps-tooth">{n}</span>)}
            </li>
          ))}
          {[...work.values()].some((w) => w.done.length) && <li className="ps-dim"><KindIcon kind="done" />{texts.done}</li>}
        </ul>
        {states.length > 0 && (
          <p className="ps-states ps-dim">
            {states.map((s) => <span key={s}><ToothGlyph number={36} state={s} crop className="mini" />{t(`tooth${s}`)}</span>)}
          </p>
        )}
        {!variant && cards.length <= 2 && cards.map((c) => {
          const story = storyOf(c.now, c.items)
          return story.steps.length > 0 && (
            <div key={c.teeth[0]} className="ps-change">
              <ToothChange tooth={c.teeth[0]!} now={c.now} story={story} texts={[sheet.labels.now!, sheet.labels.after!]} />
              <b>{t('planTooth', { n: c.teeth[0]! })}</b>
            </div>
          )
        })}
      </div>
    </section>
  )
}

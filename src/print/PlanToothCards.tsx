import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import { byTooth } from '../lib/planSteps'
import { stagesOf } from '../lib/planStages'
import { planStory, PLAN_STORY_TEXT, toothName } from '../medical/bigToothText'
import { canalCount } from '../medical/canals'
import { planKind } from '../medical/planKinds'
import { totalsOf } from '../medical/stepDiscount'
import { ToothGlyph } from '../medical/ToothGlyph'
import { TOOTH_STATES } from '../medical/toothStates'

type Step = Schemas['TreatmentStepView']
type Tooth = Schemas['ToothView']

/**
 * «Что сделаем с каждым зубом» (2026-12-17, по образцу отчётов Diagnocat): карточка на зуб — рисунок «сейчас → после»
 * (та же схема зуба, что в карте), название зуба словами, что с ним сейчас, шаги лечения простыми словами
 * ({@link planStory}: как в «Как будем лечить» у большого зуба), процедуры с этапом и ценой. Этапы без зуба — карточка
 * «Вся полость рта». Сделанное не показываем: карточки — про то, что впереди. Карту зубов не дали — рисунок «как сейчас»
 * без состояния (здоровый контур), текст тот же.
 */
export function PlanToothCards({ patientId, steps, prices }: { patientId: number; steps: Step[]; prices: boolean }) {
  const teeth = useQuery({
    queryKey: ['teeth', patientId],
    queryFn: () => unwrap(api.GET('/api/patients/{patientId}/teeth', { params: { path: { patientId } } })),
    retry: false,
  })
  const open = steps.filter((s) => !s.doneAt)
  if (!open.length) return null
  const map = new Map<number, Tooth>((teeth.data ?? []).map((t) => [t.number, t]))
  const many = stagesOf(open).length > 1
  return (
    <section className="plan-tooth-cards" aria-label="Что сделаем с каждым зубом">
      <h2>Что сделаем с каждым зубом</h2>
      {byTooth(open).map((g) => (
        <ToothCard key={g.tooth ?? 0} tooth={g.tooth} now={g.tooth != null ? map.get(g.tooth) : undefined}
          items={g.items} prices={prices} many={many} />
      ))}
    </section>
  )
}

function ToothCard({ tooth, now, items, prices, many }: {
  tooth: number | null; now?: Tooth; items: Step[]; prices: boolean; many: boolean
}) {
  const kinds = [...new Set(items.map((s) => planKind({ title: s.title, canals: s.canals })))]
  const state = now?.state ?? 'HEALTHY'
  const story = tooth != null ? planStory({ state, surfaces: now?.surfaces, endo: now?.endo }, kinds) : null
  const total = totalsOf(items).pay
  // Рассказ сам начинается с «Сейчас …» (кариес, зуба нет) — строку «Сейчас:» не повторяем
  const saysNow = story?.steps[0] === 'caries' || story?.steps[0] === 'socket'
  return (
    <article className="plan-tooth-card">
      {tooth != null && story && (
        <div className="plan-tooth-pics" aria-hidden="true">
          <figure className={state === 'MISSING' ? 'missing' : undefined}>
            <ToothGlyph number={tooth} state={state} surfaces={now?.surfaces} endo={now?.endo} />
            <figcaption>сейчас</figcaption>
          </figure>
          <span className="plan-tooth-arrow">→</span>
          <figure>
            <ToothGlyph number={tooth} state={story.look.state ?? undefined} surfaces={story.look.surfaces ?? undefined}
              endo={story.look.endo} />
            <figcaption>после</figcaption>
          </figure>
        </div>
      )}
      <div className="plan-tooth-body">
        <h3>{tooth != null ? <>Зуб {tooth} <small>— {toothName(tooth)}</small></> : 'Вся полость рта'}</h3>
        {tooth != null && !saysNow && <p className="plan-tooth-now">Сейчас: {now?.state ? TOOTH_STATES[now.state][0].toLowerCase() : 'по осмотру врача'}</p>}
        {story && story.steps.length > 0 && (
          <ol className="plan-tooth-story">
            {story.steps.map((st) => <li key={st}>{PLAN_STORY_TEXT[st]}</li>)}
          </ol>
        )}
        <ul className="plan-tooth-items">
          {items.map((s) => (
            <li key={s.id}>
              <span>{s.title}{s.canals ? ` · ${canalCount(s.canals)}` : ''}{many ? <small> · этап {s.stage ?? 1}</small> : null}</span>
              {prices && s.priceSom != null && <b>{somText(s.netSom ?? s.priceSom)}</b>}
            </li>
          ))}
        </ul>
        {prices && items.length > 1 && total > 0 && <p className="plan-tooth-total">По зубу: {somText(total)}</p>}
      </div>
    </article>
  )
}

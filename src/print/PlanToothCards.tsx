import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { somText } from '../lib/time'
import { byTooth } from '../lib/planSteps'
import { stagesOf } from '../lib/planStages'
import { toothTitle } from '../atlas/fdi'
import { translator } from '../patient/i18n'
import { planStory, PLAN_STORY_TEXT, toothName, type StoryStep } from '../medical/bigToothText'
import { canalCount, canalCountKy } from '../medical/canals'
import { planKind } from '../medical/planKinds'
import { totalsOf } from '../medical/stepDiscount'
import { ToothGlyph } from '../medical/ToothGlyph'
import { TOOTH_STATES } from '../medical/toothStates'

type Step = Schemas['TreatmentStepView']
type Tooth = Schemas['ToothView']
type Lang = 'ru' | 'ky'

/** Подписи карточек; по-кыргызски шаги и состояния — из текстов пациента (patient/i18n: plan3d_*, tooth*). Черновик — проверить носителю. */
const TEXT = {
  ru: { title: 'Что сделаем с каждым зубом', tooth: (n: number) => `Зуб ${n}`, now: 'Сейчас', before: 'сейчас', after: 'после',
    mouth: 'Вся полость рта', stage: 'этап', perTooth: 'По зубу', unknown: 'по осмотру врача' },
  ky: { title: 'Ар бир тиш менен эмне кылабыз', tooth: (n: number) => `${n}-тиш`, now: 'Азыр', before: 'азыр', after: 'кийин',
    mouth: 'Бүт ооз көңдөйү', stage: 'этап', perTooth: 'Тиш боюнча', unknown: 'дарыгер карагандан кийин' },
} as const

const KY = translator('ky')
const stepText = (st: StoryStep, lang: Lang) => (lang === 'ky' ? KY(`plan3d_${st}`) : PLAN_STORY_TEXT[st])
const nameOf = (n: number, lang: Lang) => (lang === 'ky' ? toothTitle(n, 'ky').replace(/^\d+ — /, '') : toothName(n))
const stateOf = (s: NonNullable<Tooth['state']>, lang: Lang) =>
  lang === 'ru' ? TOOTH_STATES[s][0].toLowerCase() : s === 'HEALTHY' ? 'соо' : KY(`tooth${s}`)

/**
 * «Что сделаем с каждым зубом» (2026-12-17, по образцу отчётов Diagnocat): карточка на зуб — рисунок «сейчас → после»
 * (та же схема зуба, что в карте), название зуба словами, что с ним сейчас, шаги лечения простыми словами
 * ({@link planStory}: как в «Как будем лечить» у большого зуба), процедуры с этапом и ценой. Этапы без зуба — карточка
 * «Вся полость рта». Сделанное не показываем: карточки — про то, что впереди. Карту зубов не дали — рисунок «как сейчас»
 * без состояния (здоровый контур), текст тот же.
 */
export function PlanToothCards({ patientId, steps, prices, lang = 'ru' }: { patientId: number; steps: Step[]; prices: boolean; lang?: Lang }) {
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
    <section className="plan-tooth-cards" aria-label={TEXT[lang].title} lang={lang}>
      <h2>{TEXT[lang].title}</h2>
      {byTooth(open).map((g) => (
        <ToothCard key={g.tooth ?? 0} tooth={g.tooth} now={g.tooth != null ? map.get(g.tooth) : undefined}
          items={g.items} prices={prices} many={many} lang={lang} />
      ))}
    </section>
  )
}

function ToothCard({ tooth, now, items, prices, many, lang }: {
  tooth: number | null; now?: Tooth; items: Step[]; prices: boolean; many: boolean; lang: Lang
}) {
  const x = TEXT[lang]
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
            <figcaption>{x.before}</figcaption>
          </figure>
          <span className="plan-tooth-arrow">→</span>
          <figure>
            <ToothGlyph number={tooth} state={story.look.state ?? undefined} surfaces={story.look.surfaces ?? undefined}
              endo={story.look.endo} />
            <figcaption>{x.after}</figcaption>
          </figure>
        </div>
      )}
      <div className="plan-tooth-body">
        <h3>{tooth != null ? <>{x.tooth(tooth)} <small>— {nameOf(tooth, lang)}</small></> : x.mouth}</h3>
        {tooth != null && !saysNow && <p className="plan-tooth-now">{x.now}: {now?.state ? stateOf(now.state, lang) : x.unknown}</p>}
        {story && story.steps.length > 0 && (
          <ol className="plan-tooth-story">
            {story.steps.map((st) => <li key={st}>{stepText(st, lang)}</li>)}
          </ol>
        )}
        <ul className="plan-tooth-items">
          {items.map((s) => (
            <li key={s.id}>
              <span>{s.title}{s.canals ? ` · ${lang === 'ky' ? canalCountKy(s.canals) : canalCount(s.canals)}` : ''}{many ? <small> · {x.stage} {s.stage ?? 1}</small> : null}</span>
              {prices && s.priceSom != null && <b>{somText(s.netSom ?? s.priceSom)}</b>}
            </li>
          ))}
        </ul>
        {prices && items.length > 1 && total > 0 && <p className="plan-tooth-total">{x.perTooth}: {somText(total)}</p>}
      </div>
    </article>
  )
}

import { useQuery } from '@tanstack/react-query'

import { api, unwrap, type Schemas } from '../api/client'
import { plural } from '../lib/plural'
import { somText } from '../lib/time'
import { stagesOf } from '../lib/planStages'
import { toothTitle } from '../atlas/fdi'
import { translator } from '../patient/i18n'
import { PLAN_STORY_TEXT, toothName, type StoryStep } from '../medical/bigToothText'
import { canalCount, canalCountKy } from '../medical/canals'
import { totalsOf } from '../medical/stepDiscount'
import { TOOTH_STATES } from '../medical/toothStates'
import { SheetTooth } from './PlanRowTooth'
import { alikeCards, storyOf, type CardGroup } from './planCards'

type Step = Schemas['TreatmentStepView']
type Tooth = Schemas['ToothView']
type Lang = 'ru' | 'ky'

/** Подписи карточек; по-кыргызски шаги и состояния — из текстов пациента (patient/i18n: plan3d_*, tooth*). Черновик — проверить носителю. */
const TEXT = {
  ru: { title: 'Что сделаем с каждым зубом', tooth: (n: number) => `Зуб ${n}`, now: 'Сейчас', before: 'сейчас', after: 'после',
    mouth: 'Вся полость рта', stage: 'этап', perTooth: 'По зубу', unknown: 'по осмотру врача',
    teeth: (list: string) => `Зубы ${list}`,
    alike: (n: number) => `${n} ${plural(n, 'зуб', 'зуба', 'зубов')}, одинаковое лечение`,
    pictured: (n: number) => `На рисунке — зуб ${n}`,
    eachTooth: 'За зуб', forTeeth: (n: number) => `за ${n} ${plural(n, 'зуб', 'зуба', 'зубов')}` },
  ky: { title: 'Ар бир тиш менен эмне кылабыз', tooth: (n: number) => `${n}-тиш`, now: 'Азыр', before: 'азыр', after: 'кийин',
    mouth: 'Бүт ооз көңдөйү', stage: 'этап', perTooth: 'Тиш боюнча', unknown: 'дарыгер карагандан кийин',
    teeth: (list: string) => `${list}-тиштер`,
    alike: (n: number) => `${n} тиш, бирдей дарылоо`,
    pictured: (n: number) => `Сүрөттө — ${n}-тиш`,
    eachTooth: 'Бир тишке', forTeeth: (n: number) => `${n} тишке` },
} as const

const KY = translator('ky')
const stepText = (st: StoryStep, lang: Lang) => (lang === 'ky' ? KY(`plan3d_${st}`) : PLAN_STORY_TEXT[st])
const nameOf = (n: number, lang: Lang) => (lang === 'ky' ? toothTitle(n, 'ky').replace(/^\d+ — /, '') : toothName(n))
const stateOf = (s: NonNullable<Tooth['state']>, lang: Lang) =>
  lang === 'ru' ? TOOTH_STATES[s][0].toLowerCase() : s === 'HEALTHY' ? 'соо' : KY(`tooth${s}`)

/**
 * «Что сделаем с каждым зубом» (2026-12-17, по образцу отчётов Diagnocat): карточка на зуб — рисунок «сейчас → после»
 * (та же схема зуба, что в карте), название зуба словами, что с ним сейчас, шаги лечения простыми словами
 * (`planStory`: как в «Как будем лечить» у большого зуба), процедуры с этапом и ценой. Этапы без зуба — карточка
 * «Вся полость рта». Сделанное не показываем: карточки — про то, что впереди. Карту зубов не дали — рисунок «как сейчас»
 * без состояния (здоровый контур), текст тот же. Одинаковые зубы — одной карточкой ({@link alikeCards}).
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
      {alikeCards(open, map, prices, many).map((g) => (
        <ToothCard key={g.teeth[0] ?? 0} group={g} prices={prices} many={many} lang={lang} />
      ))}
    </section>
  )
}

function ToothCard({ group, prices, many, lang }: { group: CardGroup; prices: boolean; many: boolean; lang: Lang }) {
  const x = TEXT[lang]
  const { teeth, now, items, all } = group
  const tooth = teeth[0] ?? null
  const n = teeth.length
  const story = tooth != null ? storyOf(now, items) : null
  // На карте зуб не отмечен, а рассказ начинается с «Сейчас кариес» / «зуба нет» (по услуге плана) — рисунок «сейчас»
  // такой же, иначе слева здоровый зуб и разница видна только по пломбе (владелец, 2026-12-18)
  const state = now?.state ?? (story?.steps[0] === 'caries' ? 'CARIES' : story?.steps[0] === 'socket' ? 'MISSING' : 'HEALTHY')
  const total = totalsOf(items).pay
  // Рассказ сам начинается с «Сейчас …» (кариес, зуба нет) — строку «Сейчас:» не повторяем
  const saysNow = story?.steps[0] === 'caries' || story?.steps[0] === 'socket'
  // Строка i процедур у каждого зуба карточки — сумма «× 5 = 20 000 сом» из этапов всех зубов, как в итоге плана
  const rowSum = (i: number) => totalsOf(teeth.flatMap((_, t) => all[t * items.length + i] ?? [])).pay
  return (
    <article className="plan-tooth-card">
      {tooth != null && story && (
        <div className="plan-tooth-pic">
          <div className="plan-tooth-pics" aria-hidden="true">
            <figure className={state === 'MISSING' ? 'missing' : undefined}>
              <SheetTooth number={tooth} state={state} surfaces={now?.surfaces} endo={now?.endo} bed />
              <figcaption>{x.before}</figcaption>
            </figure>
            <span className="plan-tooth-arrow">→</span>
            <figure>
              <SheetTooth number={tooth} state={story.look.state ?? undefined} surfaces={story.look.surfaces ?? undefined}
                endo={story.look.endo} bed />
              <figcaption>{x.after}</figcaption>
            </figure>
          </div>
          {n > 1 && (
            <>
              <p className="plan-tooth-numbers" aria-hidden="true">
                {teeth.map((t) => <span key={t} className={t === tooth ? 'on' : undefined}>{t}</span>)}
              </p>
              {/* Подпись, а не подсказка при наведении: в PDF и на бумаге наведения нет — без неё непонятно, чем выделен номер */}
              <p className="plan-tooth-pictured">{x.pictured(tooth)}</p>
            </>
          )}
        </div>
      )}
      <div className="plan-tooth-body">
        <h3>
          {tooth == null ? x.mouth
            : n > 1 ? <>{x.teeth(teeth.join(', '))} <small>— {x.alike(n)}</small></>
              : <>{x.tooth(tooth)} <small>— {nameOf(tooth, lang)}</small></>}
        </h3>
        {tooth != null && !saysNow && <p className="plan-tooth-now">{x.now}: {now?.state ? stateOf(now.state, lang) : x.unknown}</p>}
        {story && story.steps.length > 0 && (
          <ol className="plan-tooth-story">
            {story.steps.map((st) => <li key={st}>{stepText(st, lang)}</li>)}
          </ol>
        )}
        <ul className="plan-tooth-items">
          {items.map((s, i) => (
            <li key={s.id}>
              <span>{s.title}{s.canals ? ` · ${lang === 'ky' ? canalCountKy(s.canals) : canalCount(s.canals)}` : ''}{many ? <small> · {x.stage} {s.stage ?? 1}</small> : null}</span>
              {prices && s.priceSom != null && (n > 1
                ? <b>{somText(s.netSom ?? s.priceSom)} × {n} = {somText(rowSum(i))}</b>
                : <b>{somText(s.netSom ?? s.priceSom)}</b>)}
            </li>
          ))}
        </ul>
        {prices && items.length > 1 && total > 0 && (n > 1
          ? <p className="plan-tooth-total">{x.eachTooth}: {somText(total)} · {x.forTeeth(n)}: {somText(totalsOf(all).pay)}</p>
          : <p className="plan-tooth-total">{x.perTooth}: {somText(total)}</p>)}
      </div>
    </article>
  )
}

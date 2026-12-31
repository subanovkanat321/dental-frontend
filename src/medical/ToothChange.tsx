import type { Schemas } from '../api/client'
import type { planStory } from './bigToothText'
import { ToothGlyph } from './ToothGlyph'

/**
 * Зуб «сейчас → после» парой рисунков: в карточках «Подробно по зубам» и рядом с рисунком короткого плана.
 * На карте зуб не отмечен, а рассказ начинается с «Сейчас кариес» / «зуба нет» (по услуге плана) — рисуем слева такой же, иначе там
 * здоровый зуб и разница видна только по пломбе (владелец, 2026-12-18).
 */
export function ToothChange({ tooth, now, story, texts: [before, after] }: {
  tooth: number; now?: Schemas['ToothView']; story: ReturnType<typeof planStory>; texts: readonly [string, string]
}) {
  const state = now?.state ?? (story.steps[0] === 'caries' ? 'CARIES' : story.steps[0] === 'socket' ? 'MISSING' : 'HEALTHY')
  return (
    <div className="plan-tooth-pics" aria-hidden="true">
      <figure className={state === 'MISSING' ? 'missing' : undefined}>
        <ToothGlyph number={tooth} state={state} surfaces={now?.surfaces} endo={now?.endo} />
        <figcaption>{before}</figcaption>
      </figure>
      <span className="plan-tooth-arrow">→</span>
      <figure>
        <ToothGlyph number={tooth} state={story.look.state ?? undefined} surfaces={story.look.surfaces ?? undefined} endo={story.look.endo} />
        <figcaption>{after}</figcaption>
      </figure>
    </div>
  )
}

import type { Schemas } from '../api/client'
import { byTooth } from '../lib/planSteps'
import { planStory } from '../medical/bigToothText'
import { planKind } from '../medical/planKinds'

type Step = Schemas['TreatmentStepView']
type Tooth = Schemas['ToothView']

/** Карточка: зубы (пусто — «Вся полость рта»), что сейчас у первого, процедуры одного зуба и всех зубов карточки. */
export type CardGroup = { teeth: number[]; now?: Tooth; items: Step[]; all: Step[] }

/**
 * Одинаковые зубы — одной карточкой (2026-12-17, просьба владельца: «отметили 9 зубов, 5 из них — кариес, всё одинаково,
 * только номера меняются»). Одинаковая — совпадает всё, что пациент в карточке читает, кроме номера и рисунка: состояние
 * сейчас (и каналы), шаги по порядку, процедуры по порядку — название, каналы, этап (если этапов несколько), цена к оплате
 * (если цены видны). Хоть что-то иначе — у 24 ещё каналы, другой этап, скидка — своя карточка. Карточка стоит на месте
 * своего первого зуба. Так же объединяет PDF плана на сервере (`PlanPdf.alike`).
 */
export function alikeCards(steps: Step[], teeth: ReadonlyMap<number, Tooth>, prices: boolean, many: boolean): CardGroup[] {
  const groups = new Map<string, CardGroup>()
  for (const g of byTooth(steps)) {
    if (g.tooth == null) {
      groups.set('mouth', { teeth: [], items: g.items, all: g.items })
      continue
    }
    const now = teeth.get(g.tooth)
    const key = JSON.stringify([now?.state ?? null, now?.endo ?? null, storyOf(now, g.items).steps,
      g.items.map((s) => [s.title ?? '', s.canals ?? 0, many ? s.stage ?? 1 : 0, prices && s.priceSom != null ? s.netSom ?? s.priceSom : null])])
    const same = groups.get(key)
    if (same) {
      same.teeth.push(g.tooth)
      same.all.push(...g.items)
    } else {
      groups.set(key, { teeth: [g.tooth], now, items: g.items, all: [...g.items] })
    }
  }
  return [...groups.values()]
}

/** Рассказ «как будем лечить» по зубу сейчас и процедурам на нём (карту не дали — зуб здоров). */
export function storyOf(now: Tooth | undefined, items: Step[]) {
  const kinds = [...new Set(items.map((s) => planKind({ title: s.title, canals: s.canals })))]
  return planStory({ state: now?.state ?? 'HEALTHY', surfaces: now?.surfaces, endo: now?.endo }, kinds)
}

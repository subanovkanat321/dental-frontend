import type { Schemas } from '../api/client'

/** «Лечение каналов · 36» — что продолжают (V551). */
export function offerText(o: Schemas['ContinuationOffer']): string {
  return o.teeth.length ? `${o.name} · ${o.teeth.join(', ')}` : o.name
}

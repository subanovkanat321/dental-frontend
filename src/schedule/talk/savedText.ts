import { shortDayTitle } from '../../lib/time'
import type { Talk, TalkNext } from './useVisitTalk'

/** Когда следующий визит: «пн, 28 дек в 10:00», «пн, 28 дек утром», «пн, 28 дек». */
export function visitWhen(next: TalkNext): string {
  return shortDayTitle(next.day) + visitHour(next)
}

/** « в 10:00», « утром»; время не назвали — пусто. */
export function visitHour(next: TalkNext): string {
  return next.at == null ? '' : next.at.includes(':') ? ` в ${next.at}` : ` ${next.at}`
}

/** «Лечение кариеса · зуб 36 · заметка» — что записано, одной строкой. */
export function savedText(t: Talk): string {
  const teeth = t.teeth.map((x) => x.tooth)
  return [
    ...t.services.filter((s) => s.serviceId != null).map((s) => s.name),
    teeth.length > 0 ? `${teeth.length > 1 ? 'зубы' : 'зуб'} ${teeth.join(', ')}` : null,
    t.note.length > 0 ? 'заметка' : null,
    t.prescriptions.length > 0 ? 'назначения' : null,
    t.plan.length > 0 ? 'план' : null,
    t.next ? 'следующий визит' : null,
  ].filter(Boolean).join(' · ')
}

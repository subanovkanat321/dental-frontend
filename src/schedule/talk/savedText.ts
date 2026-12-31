import type { Talk } from './useVisitTalk'

/** «Лечение кариеса · зуб 36 · заметка» — что записано, одной строкой. */
export function savedText(t: Talk): string {
  const teeth = t.teeth.map((x) => x.tooth)
  return [
    ...t.services.filter((s) => s.serviceId != null).map((s) => s.name),
    teeth.length > 0 ? `${teeth.length > 1 ? 'зубы' : 'зуб'} ${teeth.join(', ')}` : null,
    t.note.length > 0 ? 'заметка' : null,
    t.prescriptions.length > 0 ? 'назначения' : null,
    t.plan.length > 0 ? 'план' : null,
  ].filter(Boolean).join(' · ')
}

import type { Schemas } from '../api/client'

type Item = Schemas['VisitPrescriptionsItem']

/**
 * Шаблоны — частые назначения после лечения, одной кнопкой. Только заготовка: дозу и дни врач правит под пациента
 * (вес, аллергии, другие лекарства) — лист подписывает он.
 */
export const PRESCRIPTION_TEMPLATES: { name: string; items: Item[] }[] = [
  { name: 'Обезболивающее', items: [{ drug: 'Ибупрофен', dose: '400 мг', how: 'при боли, после еды, не чаще 3 раз в день', days: 3 }] },
  { name: 'Полоскание', items: [{ drug: 'Хлоргексидин 0,05%', how: 'полоскать 30 секунд 2–3 раза в день после еды, 1–2 часа не есть', days: 7 }] },
  { name: 'После удаления', items: [
    { drug: 'Ибупрофен', dose: '400 мг', how: 'при боли, после еды, не чаще 3 раз в день', days: 3 },
    { drug: 'Хлоргексидин 0,05%', how: 'ванночки со 2-го дня, не полоскать активно', days: 7 },
  ] },
  { name: 'Антибиотик', items: [{ drug: 'Амоксициллин', dose: '500 мг', how: '3 раза в день, курс не прерывать', days: 7 }] },
]

/** «Ибупрофен 400 мг — при боли · 3 дн.» — одной строкой в списке. */
export function prescriptionLine(i: Item): string {
  const head = [i.drug, i.dose].filter(Boolean).join(' ')
  const tail = [i.how, i.days ? `${i.days} дн.` : null].filter(Boolean).join(' · ')
  return tail ? `${head} — ${tail}` : head
}

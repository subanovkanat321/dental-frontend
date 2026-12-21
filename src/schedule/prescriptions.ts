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

/** Группы препаратов: аллергия на одно — под подозрением всё в группе (пенициллин — амоксициллин, аспирин — ибупрофен). */
const DRUG_GROUPS: string[][] = [
  ['пенициллин', 'амоксициллин', 'ампициллин', 'амоксиклав', 'аугментин', 'флемоксин', 'бензилпенициллин'],
  ['ибупрофен', 'нурофен', 'аспирин', 'ацетилсалицил', 'диклофенак', 'кетопрофен', 'кеторол', 'нимесулид', 'нпвс', 'нпвп', 'кетанов', 'индометацин'],
  ['лидокаин', 'артикаин', 'ультракаин', 'убистезин', 'новокаин', 'мепивакаин', 'скандонест'],
]

const stem = (word: string) => word.slice(0, 5)

/**
 * Назначения, которые похожи на названную пациентом аллергию («Аллергия: пенициллин» → «Амоксициллин»): по названию
 * препарата и по группе. Только подсказка врачу — решает он; нет текста аллергии — пусто.
 */
export function allergyConflicts(allergy: string | null | undefined, drugs: readonly string[]): string[] {
  const words = (allergy ?? '').toLowerCase().replace(/ё/g, 'е').split(/[\s,;/.()]+/).filter((w) => w.length >= 4)
  if (words.length === 0) return []
  const same = (a: string, b: string) => stem(a) === stem(b)
  const out: string[] = []
  for (const drug of drugs) {
    const d = drug.toLowerCase().replace(/ё/g, 'е').trim()
    if (!d) continue
    const hit = words.some((w) => d.split(/[\s,;/()]+/).some((x) => x.length >= 4 && same(x, w))
      || DRUG_GROUPS.some((g) => g.some((m) => same(m, w) || w.startsWith(m)) && g.some((m) => d.startsWith(stem(m)))))
    if (hit) out.push(drug.trim())
  }
  return out
}

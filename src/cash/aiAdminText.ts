/** «7 ч 20 мин», «45 мин» — сэкономленное время в «ИИ-админ окупился». */
export function hoursText(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} мин`
  return m === 0 ? `${h} ч` : `${h} ч ${m} мин`
}

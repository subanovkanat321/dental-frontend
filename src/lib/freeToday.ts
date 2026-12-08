/**
 * «Свободно сегодня»: сервер присылает до 12 окон, по два на клинику. Показываем спокойнее (владелец 2026-12-08:
 * «не слишком ли много?») — одно ближайшее окно на клинику и не больше шести карточек. Окна уже по времени.
 */
export const FREE_TODAY_MAX = 6

export function nearestPerClinic<W extends { clinicCode: string }>(windows: W[] | null | undefined, max = FREE_TODAY_MAX): W[] {
  // Не список (пустой ответ, ошибка) — блока нет, как и раньше
  if (!Array.isArray(windows)) return []
  const seen = new Set<string>()
  const out: W[] = []
  for (const w of windows) {
    if (seen.has(w.clinicCode)) continue
    seen.add(w.clinicCode)
    out.push(w)
    if (out.length >= max) break
  }
  return out
}

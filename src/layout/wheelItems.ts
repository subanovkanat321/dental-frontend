/** Строка барабана (layout/Wheel): значение, подпись (без неё видно само значение) и «нельзя выбрать» (вне min/max). */
export type WheelItem = { value: string; label?: string; disabled?: boolean }

/** Ближайший к `from` выбираемый элемент (сначала ниже, потом выше на том же расстоянии); -1 — все закрыты. */
export function nearestEnabled(items: WheelItem[], from: number): number {
  for (let d = 0; d < items.length; d++) {
    if (items[from + d] && !items[from + d]!.disabled) return from + d
    if (items[from - d] && !items[from - d]!.disabled) return from - d
  }
  return -1
}

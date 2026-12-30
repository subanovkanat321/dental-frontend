/** Прямоугольник на экране, px холста. */
export interface ScreenBox { x0: number; x1: number; y0: number; y1: number }

/**
 * Насколько модель можно подвинуть даже без свободного места — доля её размера: «вид целиком» занимает всю высоту
 * кадра, и вверх-вниз она не сдвинулась бы совсем.
 */
const SLACK = 0.12

const clamp = (v: number, from: number, to: number) => Math.min(Math.max(v, from), to) || 0

/**
 * Сдвиг модели в рамках свободного места: есть место сбоку — до его края и не дальше, нет — чуть-чуть, на долю размера.
 * @param box где модель без сдвига
 * @param area свободная часть холста (без описания и легенды поверх него)
 */
export function clampMove(move: { x: number; y: number }, box: ScreenBox, area: ScreenBox): { x: number; y: number } {
  const w = (box.x1 - box.x0) * SLACK, h = (box.y1 - box.y0) * SLACK
  return {
    x: clamp(move.x, -Math.max(box.x0 - area.x0, w), Math.max(area.x1 - box.x1, w)),
    y: clamp(move.y, -Math.max(box.y0 - area.y0, h), Math.max(area.y1 - box.y1, h)),
  }
}

/**
 * Какую долю сдвига модель проходит «камерой вдоль модели» (0…1): приблизили — рассматривают кусочек, и он должен
 * оставаться посередине при повороте; модель целиком в кадре — двигается только на экране и крутится на новом месте.
 * @param zoom 1 — «вид целиком», 2 — вдвое ближе
 */
export const lookAround = (zoom: number) => clamp((zoom - 1.05) * 1.5, 0, 1)

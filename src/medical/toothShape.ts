import type { ToothArt } from './toothSprites'

/** Геометрия рисунка зуба 40 × 72 — общая у карты зубов (ToothGlyph) и работ лаборатории (LabTeethViews). */

/** Середина коронки — ровно посередине рисунка. */
export const CX = 20

export type Side = { art: ToothArt; /** Куда смотрит коронка: 1 — вниз (верхний зуб), −1 — вверх */ dir: 1 | -1 }

/** Уровень по оси зуба: 0 — шейка, плюс — к краю коронки, минус — к верхушке корня. */
export const level = ({ art, dir }: Side, k: number) => art.neck + dir * k

/** Коронка до края эмали: он дугой — посередине зуба ниже, к соседям выше, как на картинке. */
export function crownPath(s: Side): string {
  const { hw, tip, edge: [mid, arc] } = s.art
  const side = level(s, mid + arc), end = tip + s.dir * 6
  return `M${CX - hw - 8} ${side}H${CX - hw}Q${CX} ${level(s, mid - arc)} ${CX + hw} ${side}H${CX + hw + 8}V${end}H${CX - hw - 8}Z`
}

/** Имплант: винт сужается к верхушке, по бокам — резьба. Радиус — по ширине зуба. */
export function fixture(s: Side): { body: string; threads: string } {
  const top = Math.min(5, Math.max(3.5, s.art.hw * 0.44)), turns = 9, pitch = 2.45
  const r = (k: number) => top * (1 - 0.34 * (k / (turns * pitch)) ** 1.6)
  const at = (x: number, k: number) => `${(CX + x).toFixed(1)} ${level(s, -k).toFixed(1)}`
  const start = 1.6, end = start + turns * pitch
  const steps = Array.from({ length: turns }, (_, i) => start + i * pitch)
  const right = steps.map((k) => `L${at(r(k), k)}L${at(r(k) + 0.95, k + pitch * 0.45)}L${at(r(k), k + pitch * 0.8)}`).join('')
  const left = [...steps].reverse().map((k) => `L${at(-r(k), k + pitch * 0.8)}L${at(-r(k) - 0.95, k + pitch * 0.45)}L${at(-r(k), k)}`).join('')
  const tipR = r(turns * pitch)
  return {
    body: `M${at(-top * 0.8, -1.4)}L${at(top * 0.8, -1.4)}L${at(top, 0.6)}${right}L${at(tipR, end)}Q${at(tipR * 0.7, end + 2)} ${at(0, end + 2)}Q${at(-tipR * 0.7, end + 2)} ${at(-tipR, end)}${left}L${at(-top, 0.6)}Z`,
    threads: steps.map((k) => `M${at(-r(k) - 0.95, k + pitch * 0.45)}Q${at(0, k + pitch * 1.05)} ${at(r(k) + 0.95, k + pitch * 0.45)}`).join(''),
  }
}

/** Точки далеко за рисунком: без них у окрашенной пломбы и коронки видна тонкая линия — по границе вырезанной области. */
export const FAR = 'M-40 -40h.01v.01zM80 112h.01v.01z'

/** Металл винта с бликом; по плану — тем же красным, что вся несделанная работа. */
export const METAL = { real: ['#74868c', '#f6f9fa', '#bccace', '#74868c'], plan: ['#c0402f', '#ffeae6', '#f0a396', '#c0402f'] }

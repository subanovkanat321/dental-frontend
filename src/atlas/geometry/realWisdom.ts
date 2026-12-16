import type { WisdomPosition } from '../content'
import { CANAL_R } from './boneModel'
import { WISDOM_POSES } from './jawModel'
import { REAL_JAW_NERVE, realTooth } from './realJaw'

/**
 * «Зуб мудрости» на настоящей анатомии — чистые формулы без three.js (их проверяют тесты). Сцена — участок нижней
 * челюсти слева в своих осях, как у прежней схемы: начало — шейка 37, x — назад вдоль дуги (к ветви), y — вверх
 * (между осью 37 и вертикалью), z — к щеке (камера смотрит со щеки). Так ракурс, положения зуба и метки остаются прежними.
 * Зуб мудрости — копия 37 чуть меньше (как на «Челюсти»), положения — WISDOM_POSES (x — в долях шага 36→37).
 */

export type V3 = [number, number, number]

const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!]
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Масштаб зуба мудрости от 37 (как realJaw.WISDOM_SCALE). */
export const REAL_WISDOM_SCALE = 0.9
/** Шаг между молярами у прежней схемы (WISDOM_NEIGHBOURS): x положений — в его долях. */
const SCHEMA_STEP = 1.22

/** Оси участка: начало и базис (строки — x, y, z участка в координатах модели). */
export function wisdomFrame(): { origin: V3; x: V3; y: V3; z: V3 } {
  const t37 = realTooth(37)!, t36 = realTooth(36)!
  // «Вверх» — между осью 37 и вертикалью модели: моляр стоит почти прямо, а край кости и канал не заваливаются
  const y = norm([t37.axis[0]!, t37.axis[1]! + 1, t37.axis[2]!])
  const d = sub(t37.neck, t36.neck)
  const x = norm(sub(d, y.map((v) => v * dot(d, y))))
  return { origin: [...t37.neck] as V3, x, y, z: cross(x, y) }
}

/** Точка модели → оси участка. */
export function toWisdomLocal(p: readonly number[]): V3 {
  const f = wisdomFrame()
  const q = sub(p, f.origin)
  return [dot(q, f.x), dot(q, f.y), dot(q, f.z)]
}

/** Шаг 36→37 вдоль дуги в осях участка. */
export function molarStep(): number {
  return -toWisdomLocal(realTooth(36)!.neck)[0]
}

/** Положение по схеме (WISDOM_POSES), x — в шагах моляров этой модели. */
function basePose(pos: WisdomPosition): { x: number; y: number; tilt: number } {
  const p = WISDOM_POSES[pos]
  return { x: (p.x * molarStep()) / SCHEMA_STEP, y: p.y, tilt: p.tilt }
}

/** Наименьший зазор корней до канала (3 мм; у «в кости» — 1,6 мм), кроме «близко к нерву». */
const MIN_GAP: Record<WisdomPosition, number> = { vertical: 0.33, mesial: 0.33, horizontal: 0.33, impacted: 0.18, nerve: 0 }

/**
 * Положение зуба мудрости: шейка (x, y) и наклон к 37 (поворот вокруг z, радианы). Канал у этой модели свой, поэтому
 * зуб, который по схеме ушёл бы корнями в канал, чуть поднят (кроме «близко к нерву» — там канал поднимают к корням).
 */
export function realWisdomPose(pos: WisdomPosition): { x: number; y: number; tilt: number } {
  const p = basePose(pos)
  if (pos === 'nerve') return p
  const gap = gapOf(p)
  return gap < MIN_GAP[pos] ? { ...p, y: p.y + MIN_GAP[pos] - gap } : p
}

/** Точка зуба мудрости в осях участка: p — точка 37 (в осях участка), повёрнутая и сдвинутая как зуб мудрости. */
export function wisdomPoint(local37: readonly number[], pos: WisdomPosition): V3 {
  return pointAt(local37, realWisdomPose(pos))
}
function pointAt(local37: readonly number[], w: { x: number; y: number; tilt: number }): V3 {
  const x = local37[0]! * REAL_WISDOM_SCALE, y = local37[1]! * REAL_WISDOM_SCALE
  const c = Math.cos(w.tilt), s = Math.sin(w.tilt)
  return [w.x + x * c - y * s, w.y + x * s + y * c, local37[2]! * REAL_WISDOM_SCALE]
}

/** Ось канала нижней челюсти слева в осях участка (по x — от ветви к подбородку не важно, точки как есть). */
export function wisdomCanalLine(): V3[] {
  // От ветви вперёд, пока канал идёт к подбородку (петлю у подбородочного отверстия не берём); высоту сглаживаем —
  // точки канала найдены лучами по сетке кости и местами скачут на 1–2 мм
  const all = REAL_JAW_NERVE.left.map(toWisdomLocal)
  const line: V3[] = []
  for (const p of all) if (!line.length || p[0] < line[line.length - 1]![0]) line.push(p); else break
  for (let pass = 0; pass < 2; pass++) {
    const ys = line.map((p) => p[1])
    for (let i = 1; i < line.length - 1; i++) line[i]![1] = (ys[i - 1]! + 2 * ys[i]! + ys[i + 1]!) / 4
  }
  return line
}

/** Высота оси канала над точкой x (ломаная от ветви к подбородку; петлю у подбородочного отверстия не берём). */
export function canalYAt(x: number, line: readonly V3[] = wisdomCanalLine()): number {
  const pts = [...line].reverse()
  if (x <= pts[0]![0]) return pts[0]![1]
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1)
  }
  return pts[pts.length - 1]![1]
}

/** Верхушки корней 37 (концы каналов) в осях участка. */
function apices37(): V3[] {
  const t = realTooth(37)!
  const ends = t.canals.filter((c) => c.length).map((c) => c[c.length - 1]!)
  return (ends.length ? ends : [t.apex]).map(toWisdomLocal)
}
/** Верхушки корней зуба мудрости в осях участка. */
export function wisdomApices(pos: WisdomPosition): V3[] {
  return apices37().map((p) => wisdomPoint(p, pos))
}

/** Зазор от верхушек корней до стенки неподвинутого канала (минус — корень в канале). */
function gapOf(w: { x: number; y: number; tilt: number }): number {
  return Math.min(...apices37().map((p) => pointAt(p, w)).map((a) => a[1] - (canalYAt(a[0]) + CANAL_R)))
}

/** Сдвиг канала по y: только у «близко к нерву» — канал поднят, корни его касаются. */
export function canalShift(pos: WisdomPosition): number {
  return pos === 'nerve' ? gapOf(realWisdomPose(pos)) + 0.02 : 0
}

/** Зазор с учётом сдвига канала (для тестов). */
export function realWisdomRootGap(pos: WisdomPosition): number {
  return gapOf(realWisdomPose(pos)) - canalShift(pos)
}

/** Точки меток: 38 (над коронкой), 37, кость, нерв — в осях участка (z — к камере). Десны в анатомии нет. */
export function realWisdomAnchors(pos: WisdomPosition): Record<'w38' | 'w37' | 'bone' | 'nerve', V3> {
  const t = realTooth(37)!
  const tip37 = toWisdomLocal(t.tip)
  const crown = wisdomPoint([tip37[0], tip37[1] + 0.05, tip37[2]], pos)
  const step = molarStep()
  const nx = -step * 0.55
  return {
    w38: [crown[0], crown[1], 0.45],
    w37: [tip37[0], tip37[1] + 0.05, 0.45],
    bone: [-step * 1.4, -1.2, 0.62],
    nerve: [nx, canalYAt(nx) + canalShift(pos), 0.5],
  }
}

import { CROWN_H, shapeOf, SHAPES } from './jawModel'

/**
 * «Брекеты»: скученные зубы до лечения и куда они приходят. Чистые формулы без three.js (их проверяют тесты),
 * по ним двигает зубы engine/bracesScene.ts. Сдвиги — в осях места зуба на дуге: dn — к губе (+) или к языку,
 * dt — вдоль дуги, dy — выше/ниже края (к плоскости смыкания +), rot — поворот вокруг оси зуба, градусы.
 * Картина типовая: «тесно стоящие передние зубы», не чей-то снимок.
 */

export const ORTHO_IDS = ['braces', 'aligners'] as const
export type OrthoId = (typeof ORTHO_IDS)[number]
export const isOrthoId = (v: unknown): v is OrthoId => (ORTHO_IDS as readonly unknown[]).includes(v)
/** Пункты вида «Брекеты»: ролики брекетов и элайнеров и «как двигается зуб» (один зуб в кости, movementModel.ts). */
export const ORTHO_VIEWS = [...ORTHO_IDS, 'movement'] as const
export type OrthoView = (typeof ORTHO_VIEWS)[number]

export interface ToothPose {
  dn: number
  dt: number
  dy: number
  rot: number
}

/** Зубы с брекетами (видны спереди): от вторых премоляров до вторых премоляров на обеих челюстях. */
export const BRACKET_TEETH: readonly number[] = [15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35]

const ZERO: ToothPose = { dn: 0, dt: 0, dy: 0, rot: 0 }

/**
 * Скученность: верхний боковой резец «спрятался» к нёбу и развёрнут, клык стоит выше и снаружи дуги,
 * центральные чуть развёрнуты; внизу резцы налезают друг на друга.
 */
const CROWDED: Partial<Record<number, ToothPose>> = {
  11: { dn: 0.04, dt: 0, dy: 0, rot: 12 },
  21: { dn: 0.06, dt: 0, dy: -0.03, rot: -9 },
  12: { dn: -0.2, dt: 0.04, dy: -0.06, rot: 24 },
  22: { dn: -0.17, dt: -0.03, dy: -0.04, rot: -20 },
  13: { dn: 0.2, dt: -0.03, dy: -0.24, rot: -10 },
  23: { dn: 0.14, dt: 0.02, dy: -0.16, rot: 8 },
  41: { dn: 0.12, dt: 0.03, dy: 0.02, rot: 16 },
  31: { dn: -0.04, dt: 0, dy: 0, rot: -8 },
  42: { dn: -0.14, dt: 0.02, dy: -0.03, rot: -22 },
  32: { dn: 0.12, dt: -0.03, dy: 0.02, rot: 25 },
  33: { dn: -0.05, dt: 0, dy: 0, rot: 6 },
}

/**
 * Положение зубов конкретного пациента (кабинет: «Мои брекеты в 3D»): врач задал исходный вид — движок берёт его вместо типовой
 * скученности. null — типовая картина. Одно на всё приложение: в кабинете пациента показывается одна сцена брекетов.
 */
let patientCrowding: Partial<Record<number, ToothPose>> | null = null
export function setPatientCrowding(poses: Partial<Record<number, ToothPose>> | null): void {
  patientCrowding = poses
}
/** Типовая скученность — стартовый шаблон для врача («Типовая скученность» в редакторе). */
export function crowdedTemplate(): Record<number, ToothPose> {
  return Object.fromEntries(Object.entries(CROWDED).map(([k, v]) => [Number(k), { ...v! }]))
}

export function crowdedPose(fdi: number): ToothPose {
  return patientCrowding ? patientCrowding[fdi] ?? ZERO : CROWDED[fdi] ?? ZERO
}
/** Положение после лечения: зуб на своём месте дуги (одно на все зубы). */
export function normalPose(): ToothPose {
  return ZERO
}

/** Положение зуба на доле лечения a (0 — до, 1 — после); зубы двигаются плавно и не одновременно. */
export function alignAt(fdi: number, a: number): ToothPose {
  const c = crowdedPose(fdi)
  if (a >= 1) return normalPose()
  const k = a <= 0 ? 0 : a * a * (3 - 2 * a)
  const l = (v: number) => v * (1 - k)
  return { dn: l(c.dn), dt: l(c.dt), dy: l(c.dy), rot: l(c.rot) }
}

/**
 * Губная поверхность коронки на середине её высоты: z в координатах формы (там SDF зуба переходит через ноль) —
 * туда клеят брекет. Ищем шагом 0,005 от края коробки к центру.
 */
export function labialZ(fdi: number): number {
  const shape = shapeOf(fdi)
  const y = CROWN_H[shape] * 0.5
  for (let z = 0.8; z > 0; z -= 0.005) if (SHAPES[shape](0, y, z) < 0) return z
  return 0
}

/** Язычная поверхность у шейки (z < 0) — для несъёмного ретейнера. */
export function lingualZ(fdi: number): number {
  const shape = shapeOf(fdi)
  const y = CROWN_H[shape] * 0.35
  for (let z = -0.8; z < 0; z += 0.005) if (SHAPES[shape](0, y, z) < 0) return z
  return 0
}

/** Высота брекета на коронке (доля высоты от шейки). */
export const BRACKET_H = 0.5

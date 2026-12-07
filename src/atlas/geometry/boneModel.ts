import type { WisdomPosition } from '../content'
import { archAt, shapeOf, toothArc, toothPlacement, WISDOM_POSES, WISDOM_SCALE, type JawShape } from './jawModel'

/**
 * Кость челюстей и нижнечелюстной канал — чистые формулы без three.js (их проверяют тесты, по ним строит
 * сетки engine/boneScene.ts). Единица — 9 мм, как у зубов; s — мм вдоль дуги от середины (минус — правая
 * сторона пациента), n — смещение поперёк дуги (плюс — к щеке, минус — к языку).
 *
 * Нижняя челюсть: тело (в нём стоят корни) и начало ветви за последним моляром. Внутри — канал: входит
 * в кость через отверстие на внутренней стороне ветви, идёт вниз и вперёд под корнями моляров и выходит
 * подбородочным отверстием между премолярами. Верхняя — альвеолярный отросток и гайморовы пазухи над
 * корнями верхних моляров.
 */

const MM = 1 / 9

/** Длина корня процедурной формы (от шейки до верхушки) в единицах формы — замер сеток buildProceduralJawShapes. */
export const ROOT_DEPTH: Record<JawShape, number> = {
  incisorUpperCentral: 1.36, incisorUpperLateral: 1.36, incisorLower: 1.31, canineUpper: 1.76, canineLower: 1.61,
  premolarUpper: 1.31, premolarLower: 1.46, molarUpper: 1.6, molarLower: 1.91,
}

/** Шейка и верхушка корня зуба по высоте (y): у нижнего верхушка ниже шейки, у верхнего — выше. */
export function toothNeckApex(fdi: number): { neck: number; apex: number } {
  const p = toothPlacement(fdi)
  const root = ROOT_DEPTH[shapeOf(fdi)] * p.scale
  return { neck: p.y, apex: p.upper ? p.y + root : p.y - root }
}

/** Точка дуги на длине s и нормаль наружу (к щеке/губе) в плоскости xz. Нижняя дуга уже и сдвинута назад, как у зубов. */
export function archFrame(s: number, upper: boolean): { x: number; z: number; nx: number; nz: number } {
  const side = s < 0 ? -1 : 1
  const a = archAt(Math.abs(s), upper ? 1 : 0.94)
  return { x: side * a.x * MM, z: (a.z + (upper ? 0 : -1.2)) * MM, nx: -side * a.tz, nz: a.tx }
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Высоты шеек и верхушек зубов одной стороны по s — между зубами линейно, за крайними — как у крайнего. */
function profileAlong(upper: boolean): (s: number) => { neck: number; apex: number } {
  const q = upper ? 2 : 3
  const pts = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ s: toothArc(q * 10 + n).s, ...toothNeckApex(q * 10 + n) }))
  return (sAbs) => {
    if (sAbs <= pts[0]!.s) return pts[0]!
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!
      if (sAbs <= b.s) {
        const t = (sAbs - a.s) / (b.s - a.s)
        return { neck: a.neck + (b.neck - a.neck) * t, apex: a.apex + (b.apex - a.apex) * t }
      }
    }
    return pts[pts.length - 1]!
  }
}
const LOWER_TEETH = profileAlong(false)
const UPPER_TEETH = profileAlong(true)

/** Дистальный край последнего нижнего моляра (38), мм по дуге — дальше начинается ветвь. */
export const LOWER_LAST = toothArc(38).s + toothArc(38).w / 2
/** Конец показанной ветви, мм по дуге: начало ветви, до сустава не доводим. */
export const RAMUS_END = LOWER_LAST + 15
/** Верх показанной ветви (чуть выше плоскости смыкания). */
const RAMUS_TOP = 0.25
/** Край верхней кости за последним моляром (бугор челюсти), мм. */
export const UPPER_END = toothArc(28).s + toothArc(28).w / 2 + 2.5

/**
 * Сечение кости на длине s: верх (гребень у шеек зубов), низ и полуширина поперёк дуги.
 * Нижняя: гребень на 1,3 мм ниже шеек, низ — под каналом, спереди выше (подбородок), сзади гребень
 * поднимается в ветвь, а кость становится тоньше. Верхняя: гребень над шейками, верх — над верхушками корней.
 */
export function boneSection(s: number, upper: boolean): { top: number; bottom: number; half: number } {
  const a = Math.abs(s)
  if (upper) {
    const t = UPPER_TEETH(Math.min(a, UPPER_END))
    const half = 0.48 + 0.3 * smooth(8, 34, a) - 0.18 * smooth(UPPER_END - 4, UPPER_END, a)
    // Над молярами кость выше — в ней гайморова пазуха
    return { top: t.neck + 0.14, bottom: Math.max(t.apex + 0.4, 3.1) + 0.65 * smooth(18, 34, a), half }
  }
  const t = LOWER_TEETH(Math.min(a, LOWER_LAST))
  const ramus = smooth(LOWER_LAST - 2, RAMUS_END, a)
  const crest = t.neck - 0.14
  return {
    top: crest + (RAMUS_TOP - crest) * ramus,
    bottom: -4.7 + 0.3 * smooth(10, 36, a) + 0.3 * ramus,
    half: 0.5 + 0.24 * smooth(8, 34, a) - 0.4 * ramus,
  }
}

/** Точка в кости: s по дуге, n поперёк (единицы модели), y — высота. */
export function bonePoint(s: number, n: number, y: number, upper = false): [number, number, number] {
  const f = archFrame(s, upper)
  return [f.x + f.nx * n, y, f.z + f.nz * n]
}

/** Радиус канала и нерва в нём (единицы модели): канал ~2,7 мм в диаметре, нерв ~1,3 мм. */
export const CANAL_R = 0.15
export const NERVE_R = 0.07

/** Середина тела челюсти по высоте на длине s — там подбородочное отверстие. */
const midHeight = (s: number) => { const b = boneSection(s, false); return (b.top + b.bottom) / 2 }
/** Подбородочное отверстие: между корнями 34 и 35 (44 и 45), мм по дуге. */
export const MENTAL_S = (toothArc(34).s + toothArc(35).s) / 2

/**
 * Опорные точки нижнечелюстного канала левой стороны (s > 0), от отверстия на ветви к подбородочному:
 * [s, n, y]. Под корнями моляров канал на 0,5 ниже верхушек (~4,5 мм) — у этой «средней» челюсти корни
 * его не касаются (это показывает положение «Корни близко к нерву» на «Мудрости»).
 */
export function canalKeys(): [number, number, number][] {
  const apex = (fdi: number) => toothNeckApex(fdi).apex
  const s = (fdi: number) => toothArc(fdi).s
  const ramusHalf = boneSection(RAMUS_END - 4, false).half
  return [
    // Нижнечелюстное отверстие — на внутренней (язычной) стороне ветви
    [RAMUS_END - 4, -ramusHalf, -0.95],
    [LOWER_LAST + 4, -0.2, -2.45],
    [s(38), -0.1, apex(38) - 0.5],
    [s(37), -0.05, apex(37) - 0.5],
    [s(36), 0, apex(36) - 0.5],
    [s(35), 0.12, apex(35) - 0.45],
    [MENTAL_S + 1.5, 0.38, midHeight(MENTAL_S) - 0.25],
    // Подбородочное отверстие — на наружной стороне тела
    [MENTAL_S, boneSection(MENTAL_S, false).half, midHeight(MENTAL_S)],
  ]
}

/** Нерв длиннее канала: входит в ветвь снаружи кости и выходит из подбородочного отверстия к губе. */
export function nerveKeys(): [number, number, number][] {
  const keys = canalKeys()
  const [s0, n0, y0] = keys[0]!
  const [s1, n1, y1] = keys[keys.length - 1]!
  return [[s0 + 1.5, n0 - 0.3, y0 + 0.3], ...keys, [s1 - 3, n1 + 0.22, y1 + 0.22], [s1 - 6, n1 + 0.3, y1 + 0.55]]
}

/** Гайморова пазуха левой стороны: центр, полуоси (поперёк дуги, высота, вдоль дуги) и поворот вокруг y. */
export function sinusShape(): { center: [number, number, number]; radii: [number, number, number]; rotY: number } {
  const s = (toothArc(26).s + toothArc(27).s) / 2
  const f = archFrame(s, true)
  // Дно пазухи — на уровне верхушек корней 26 и 27: корни подходят к нему вплотную
  const floor = (toothNeckApex(26).apex + toothNeckApex(27).apex) / 2 - 0.04
  const ry = 0.55
  return { center: [f.x - f.nx * 0.1, floor + ry, f.z - f.nz * 0.1], radii: [0.62, ry, 1.15], rotY: Math.atan2(-f.nz, f.nx) }
}

/** Точки меток на «Челюсти», когда показаны кость и нерв (нижние — в координатах нижней челюсти). */
export function jawBoneAnchors(): { nerve: [number, number, number]; jawbone: [number, number, number]; sinus: [number, number, number] } {
  // Камера с «Корни и нерв» — вполоборота слева у пациента: нерв — под 36 слева, кость — на ветви слева
  const k = canalKeys()[4]!
  const sin = sinusShape()
  const ramus = boneSection(RAMUS_END - 3, false)
  return {
    nerve: bonePoint(k[0], k[1], k[2]),
    jawbone: bonePoint(RAMUS_END - 3, ramus.half, (ramus.top + ramus.bottom) / 2 - 0.4),
    sinus: [sin.center[0], sin.center[1] + sin.radii[1] * 0.4, sin.center[2]],
  }
}

/**
 * «Зуб мудрости» — участок челюсти сбоку (x вдоль дуги, 47 в нуле). Канал идёт под корнями и сзади
 * поднимается к ветви. Высота канала под 48 (x ≈ 1,2) у каждого положения своя: у разных людей канал
 * проходит по-разному, а «близко к нерву» — как раз случай, когда корни его касаются.
 */
export const WISDOM_CANAL_Y: Record<WisdomPosition, number> = {
  vertical: -2.5, mesial: -2.5, horizontal: -2.5, impacted: -3.25, nerve: -2.05,
}
/** Подъём канала вдоль x относительно точки под 48: спереди ниже, к ветви выше. */
const WISDOM_CANAL_RISE: readonly (readonly [number, number])[] = [[-2.3, -0.26], [-1.2, -0.2], [0, -0.1], [1.2, 0], [2.2, 0.2], [3.3, 0.6]]
export function wisdomCanalRise(x: number): number {
  const r = WISDOM_CANAL_RISE
  if (x <= r[0]![0]) return r[0]![1]
  for (let i = 0; i < r.length - 1; i++) {
    const [ax, ay] = r[i]!, [bx, by] = r[i + 1]!
    if (x <= bx) return ay + ((by - ay) * (x - ax)) / (bx - ax)
  }
  return r[r.length - 1]![1]
}
/** Края кости в сцене «зуб мудрости» по x и её высота. */
export const WISDOM_BONE = { x0: -2.1, x1: 3.1, height: 3.7, depth: 1.5 }

/** Зазор между верхушкой корня зуба мудрости и стенкой канала (отрицательный — корень заходит в канал). */
export function wisdomRootGap(pos: WisdomPosition): number {
  const p = WISDOM_POSES[pos]
  const root = ROOT_DEPTH.molarLower * WISDOM_SCALE
  const tx = p.x + Math.sin(p.tilt) * root
  const ty = p.y - Math.cos(p.tilt) * root
  return ty - (WISDOM_CANAL_Y[pos] + wisdomCanalRise(tx) + CANAL_R)
}

/** Метка нерва в сцене «зуб мудрости»: на канале под 46–47, на передней стенке кости. */
export function wisdomNerveAnchor(pos: WisdomPosition): [number, number, number] {
  const x = -0.6
  return [x, WISDOM_CANAL_Y[pos] + wisdomCanalRise(x), WISDOM_BONE.depth / 2 + 0.03]
}

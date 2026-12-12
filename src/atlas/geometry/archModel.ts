import { archFrame, boneSection, bonePoint, canalKeys, CANAL_R, MENTAL_S } from './boneModel'
import { toothArc } from './jawModel'

/**
 * «Все зубы на имплантах» (вид атласа «Импланты»): где стоят импланты при All-on-4, All-on-6, скуловых имплантах
 * и съёмном протезе на балке или замках. Чистые формулы без three.js — их проверяют тесты (импланты в кости, не
 * задевают нерв и пазуху), по ним строит сцену engine/archScene.ts.
 *
 * Координаты — как у «Челюсти» (boneModel): единица 9 мм, s — мм вдоль дуги от середины (минус — правая сторона
 * пациента), n — поперёк дуги (плюс — к щеке). Схема типовая: число, длину и наклон имплантов врач подбирает по КТ.
 */

export type Vec3 = [number, number, number]

/** Сценарии вида «Импланты». */
export const ARCH_IDS = ['all4-lower', 'all4-upper', 'all6', 'zygoma', 'bar', 'locator'] as const
export type ArchId = (typeof ARCH_IDS)[number]
export const isArchId = (v: unknown): v is ArchId => (ARCH_IDS as readonly unknown[]).includes(v)

/** Что появляется на шаге сценария (сцена показывает всё, что «введено» на этом шаге и раньше). */
export type ArchAction =
  | { kind: 'implants'; group: number }
  | { kind: 'mu' }
  | { kind: 'prosthesis' }
  | { kind: 'screws' }
  | { kind: 'bar' }
  | { kind: 'locators' }
  | { kind: 'denture' }

/** Что подсветить на шаге: нерв (нижняя), пазуху или скуловую кость (верхняя). */
export type ArchFocus = 'nerve' | 'sinus' | 'zygoma'

export interface ArchStep {
  actions: ArchAction[]
  focus?: ArchFocus
}

/** Имплант: точка платформы (у гребня кости), верхушка, радиус; group — на каком шаге его ставят. */
export interface ArchImplant {
  fdi: number
  platform: Vec3
  apex: Vec3
  radius: number
  group: number
  zygoma: boolean
  /** Наклон оси от вертикали, градусы (для подписи и тестов). */
  tilt: number
}

export interface ArchPlan {
  id: ArchId
  upper: boolean
  implants: ArchImplant[]
  /** Несъёмный протез на винтах или съёмный на балке/замках. */
  fixed: boolean
  steps: ArchStep[]
  /** Зубы протеза (FDI). */
  teeth: number[]
}

const MM = 1 / 9
const DEG = Math.PI / 180
/** Радиус обычного импланта ~4 мм в диаметре, скулового — ~4 мм у верхушки, длина 35–50 мм. */
const R = 0.21
const R_ZYGOMA = 0.2

/** Середина коронки зуба на дуге со знаком стороны: правая сторона пациента (1-й и 4-й квадрант) — минус. */
export function arcS(fdi: number): number {
  const q = Math.floor(fdi / 10)
  return (q === 1 || q === 4 ? -1 : 1) * toothArc(fdi).s
}

/** Высота гребня кости на длине s: у нижней — верх кости, у верхней — низ альвеолярного отростка. */
export function crestY(s: number, upper: boolean): number {
  return boneSection(s, upper).top
}

/** Единичная касательная дуги в сторону середины (мезиально) в плоскости xz. */
export function mesialDir(s: number, upper: boolean): [number, number] {
  const a = archFrame(s, upper)
  const b = archFrame(s - Math.sign(s || 1) * 0.5, upper)
  const dx = b.x - a.x, dz = b.z - a.z
  const l = Math.hypot(dx, dz) || 1
  return [dx / l, dz / l]
}

/**
 * Имплант по месту зуба: платформа на гребне (n — сдвиг поперёк дуги), ось вглубь кости, наклон tilt градусов
 * мезиально (верхушка к середине дуги, платформа дальше — так при All-on-4 обходят нерв и пазуху), длина L мм.
 */
function implant(fdi: number, upper: boolean, o: { tilt?: number; length: number; group: number; at?: number; n?: number }): ArchImplant {
  const s = o.at ?? arcS(fdi)
  const n = o.n ?? 0
  const top = crestY(s, upper)
  const platform = bonePoint(s, n, top, upper)
  const t = (o.tilt ?? 0) * DEG
  const [mx, mz] = mesialDir(s, upper)
  const down = upper ? 1 : -1
  const L = o.length * MM
  const dir: Vec3 = [mx * Math.sin(t), down * Math.cos(t), mz * Math.sin(t)]
  const apex: Vec3 = [platform[0] + dir[0] * L, platform[1] + dir[1] * L, platform[2] + dir[2] * L]
  return { fdi, platform, apex, radius: R, group: o.group, zygoma: false, tilt: o.tilt ?? 0 }
}

/**
 * Гайморова пазуха для сцены «Импланты» — схематично и крупнее, чем на «Челюсти»: от 25 до 28, передняя
 * стенка — у второго премоляра (так чаще и бывает; на «Челюсти» показана только её нижняя часть у моляров).
 * Центр, полуоси (поперёк дуги, высота, вдоль дуги) и поворот вокруг y. Левая сторона; правая — зеркально.
 */
export function archSinus(): { center: Vec3; radii: Vec3; rotY: number } {
  const s = arcS(26) + 1.5
  const f = archFrame(s, true)
  const floor = crestY(s, true) + 0.72
  const ry = 0.85
  return { center: [f.x - f.nx * 0.05, floor + ry, f.z - f.nz * 0.05], radii: [0.7, ry, 1.45], rotY: Math.atan2(-f.nz, f.nx) }
}

/** Скуловая кость — схематично: тело над пазухой и снаружи от неё (левая сторона; правая — зеркально). */
export function archZygoma(): { center: Vec3; radii: Vec3; rotY: number } {
  const s = arcS(26) + 2
  const f = archFrame(s, true)
  const y = crestY(s, true) + 3.55
  return { center: [f.x + f.nx * 1.25, y, f.z + f.nz * 1.25], radii: [0.55, 0.5, 1.15], rotY: Math.atan2(-f.nz, f.nx) }
}

/**
 * Скуловой имплант: платформа на гребне у второго премоляра чуть к нёбу, верхушка — в теле скуловой кости.
 * Длина получается ~40 мм (обычные — 10–13 мм).
 */
function zygomatic(side: 1 | -1, group: number): ArchImplant {
  const s = side * (arcS(25) + 2)
  const platform = bonePoint(s, -0.2, crestY(s, true), true)
  const z = archZygoma()
  const apex: Vec3 = [side * z.center[0], z.center[1] - 0.05, z.center[2]]
  const dx = apex[0] - platform[0], dy = apex[1] - platform[1], dz = apex[2] - platform[2]
  const tilt = Math.acos(dy / Math.hypot(dx, dy, dz)) / DEG
  return { fdi: side > 0 ? 25 : 15, platform, apex, radius: R_ZYGOMA, group, zygoma: true, tilt }
}

const LOWER_ARCH = [46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36]
const UPPER_ARCH = [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26]
/** Съёмный протез — полная дуга до седьмых зубов. */
const LOWER_FULL = [47, ...LOWER_ARCH, 37]

const FIXED_STEPS = (focus?: ArchFocus): ArchStep[] => [
  { actions: [] },
  { actions: [{ kind: 'implants', group: 0 }] },
  { actions: [{ kind: 'implants', group: 1 }], focus },
  { actions: [{ kind: 'mu' }] },
  { actions: [{ kind: 'prosthesis' }] },
  { actions: [{ kind: 'screws' }] },
]

/**
 * All-on-4 нижняя: два прямых импланта у 32 и 42 и два наклонных (~35°) — платформа у второго премоляра,
 * верхушка перед подбородочным отверстием: нерв остаётся позади. Верхняя: прямые у 12 и 22, наклонные — вдоль
 * передней стенки пазухи. All-on-6: шесть прямых (32, 34, 36 и 42, 44, 46); у шестых — короче, над каналом.
 */
export const ARCH_PLANS: Record<ArchId, ArchPlan> = (() => {
  // Платформа наклонного нижнего — у 35 (дистальнее подбородочного отверстия), верхушка ~7 мм мезиальнее
  const tiltedLower = (side: 1 | -1) => implant(side > 0 ? 34 : 44, false, { tilt: 35, length: 13, group: 1, at: side * (MENTAL_S + 3.2) })
  const tiltedUpper = (side: 1 | -1) => implant(side > 0 ? 24 : 14, true, { tilt: 35, length: 15, group: 1, at: side * (arcS(25) - 1.0), n: -0.05 })
  return {
    'all4-lower': {
      id: 'all4-lower', upper: false, fixed: true, teeth: LOWER_ARCH, steps: FIXED_STEPS('nerve'),
      implants: [implant(42, false, { length: 13, group: 0 }), implant(32, false, { length: 13, group: 0 }), tiltedLower(-1), tiltedLower(1)],
    },
    'all4-upper': {
      id: 'all4-upper', upper: true, fixed: true, teeth: UPPER_ARCH, steps: FIXED_STEPS('sinus'),
      implants: [implant(12, true, { length: 13, group: 0 }), implant(22, true, { length: 13, group: 0 }), tiltedUpper(-1), tiltedUpper(1)],
    },
    all6: {
      id: 'all6', upper: false, fixed: true, teeth: LOWER_ARCH, steps: FIXED_STEPS('nerve'),
      implants: [
        ...[42, 32, 44, 34].map((f) => implant(f, false, { length: 12, group: 0 })),
        ...[46, 36].map((f) => implant(f, false, { length: 8.5, group: 1 })),
      ],
    },
    zygoma: {
      id: 'zygoma', upper: true, fixed: true, teeth: UPPER_ARCH, steps: FIXED_STEPS('zygoma'),
      implants: [implant(12, true, { length: 13, group: 0 }), implant(22, true, { length: 13, group: 0 }), zygomatic(-1, 1), zygomatic(1, 1)],
    },
    bar: {
      id: 'bar', upper: false, fixed: false, teeth: LOWER_FULL,
      steps: [{ actions: [] }, { actions: [{ kind: 'implants', group: 0 }] }, { actions: [{ kind: 'bar' }] }, { actions: [{ kind: 'denture' }] }],
      implants: [42, 32, 44, 34].map((f) => implant(f, false, { length: 11, group: 0, at: arcS(f) * (f % 10 === 4 ? 0.95 : 1) })),
    },
    locator: {
      id: 'locator', upper: false, fixed: false, teeth: LOWER_FULL,
      steps: [{ actions: [] }, { actions: [{ kind: 'implants', group: 0 }] }, { actions: [{ kind: 'locators' }] }, { actions: [{ kind: 'denture' }] }],
      implants: [43, 33].map((f) => implant(f, false, { length: 11, group: 0 })),
    },
  }
})()

/** На каком шаге сценария появляется действие (−1 — не появляется). */
export function stepOf(plan: ArchPlan, match: (a: ArchAction) => boolean): number {
  return plan.steps.findIndex((s) => s.actions.some(match))
}

/** Ось импланта (единичный вектор от платформы к верхушке) и длина. */
export function implantAxis(i: ArchImplant): { dir: Vec3; length: number } {
  const d: Vec3 = [i.apex[0] - i.platform[0], i.apex[1] - i.platform[1], i.apex[2] - i.platform[2]]
  const l = Math.hypot(...d)
  return { dir: [d[0] / l, d[1] / l, d[2] / l], length: l }
}

/**
 * Верх переходника (мультиюнита) над имплантом — к нему прикручивают протез. Переходник выводит наклонный
 * имплант «в вертикаль»: верх — строго над платформой, на ~3 мм выше десны.
 */
export function muTop(i: ArchImplant, upper: boolean): Vec3 {
  const up = upper ? -1 : 1
  return [i.platform[0], i.platform[1] + up * 0.42, i.platform[2]]
}

/** Точки нижнечелюстного канала (обе стороны) — ломаная в координатах модели; для проверок «не задели нерв». */
export function canalPolyline(): Vec3[][] {
  const keys = canalKeys()
  return [1, -1].map((side) => keys.map(([s, n, y]) => bonePoint(side * s, n, y)))
}

/** Расстояние от точки до отрезка. */
export function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]
  const px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2]
  const t = Math.max(0, Math.min(1, (bx * px + by * py + bz * pz) / (bx * bx + by * by + bz * bz || 1)))
  return Math.hypot(a[0] + bx * t - p[0], a[1] + by * t - p[1], a[2] + bz * t - p[2])
}

/** Наименьшее расстояние между двумя отрезками — перебором точек (точности до 0,01 хватает). */
export function segmentsDistance(a0: Vec3, a1: Vec3, b0: Vec3, b1: Vec3): number {
  let best = Infinity
  for (let i = 0; i <= 40; i++) {
    const t = i / 40
    best = Math.min(best, segmentDistance([a0[0] + (a1[0] - a0[0]) * t, a0[1] + (a1[1] - a0[1]) * t, a0[2] + (a1[2] - a0[2]) * t], b0, b1))
  }
  return best
}

/** Зазор от импланта до стенки нижнечелюстного канала (минус — задел). */
export function nerveClearance(i: ArchImplant): number {
  let best = Infinity
  for (const line of canalPolyline()) {
    for (let k = 0; k < line.length - 1; k++) best = Math.min(best, segmentsDistance(i.platform, i.apex, line[k]!, line[k + 1]!))
  }
  return best - CANAL_R - i.radius
}

/** Точка внутри эллипсоида (центр, полуоси поперёк/высота/вдоль, поворот вокруг y; side — сторона). */
export function insideEllipsoid(p: Vec3, e: { center: Vec3; radii: Vec3; rotY: number }, side: 1 | -1, grow = 0): boolean {
  const cx = side * e.center[0]
  const rot = side > 0 ? e.rotY : Math.PI - e.rotY
  const dx = p[0] - cx, dy = p[1] - e.center[1], dz = p[2] - e.center[2]
  // Поворот точки в оси эллипсоида (обратный повороту сетки вокруг y)
  const c = Math.cos(rot), s = Math.sin(rot)
  const lx = dx * c - dz * s, lz = dx * s + dz * c
  return (lx / (e.radii[0] + grow)) ** 2 + (dy / (e.radii[1] + grow)) ** 2 + (lz / (e.radii[2] + grow)) ** 2 < 1
}

/** Точки вдоль импланта (с шагом ~1 мм) — для проверок. */
export function implantSamples(i: ArchImplant): Vec3[] {
  const out: Vec3[] = []
  const n = 16
  for (let k = 0; k <= n; k++) {
    const t = k / n
    out.push([i.platform[0] + (i.apex[0] - i.platform[0]) * t, i.platform[1] + (i.apex[1] - i.platform[1]) * t, i.platform[2] + (i.apex[2] - i.platform[2]) * t])
  }
  return out
}

/** Высота шейки зуба протеза на длине s — от неё отсчитываем основание протеза. */
export function neckY(s: number, upper: boolean): number {
  return crestY(s, upper) + (upper ? -0.14 : 0.14)
}

export { MENTAL_S }

import { JAW_GAP } from './jawModel'

/**
 * Виды прикуса для «Челюсти». Модели зубов те же — меняется только положение: нижняя челюсть сдвигается и
 * поворачивается целиком (вперёд-назад, вбок, раскрытие вокруг сустава), а передние зубы обеих челюстей
 * выдвигаются из десны или уходят в неё (насколько резцы перекрывают друг друга). Чистая математика без three.js —
 * её же проверяют тесты и по ней ставится метка выбранного зуба.
 */
export const BITE_IDS = ['normal', 'deep', 'open', 'distal', 'mesial', 'cross'] as const
export type BiteType = (typeof BITE_IDS)[number]

/**
 * Положение при сомкнутых зубах (единица — 9 мм, как у модели): сдвиг нижней челюсти вбок (dx, + — влево у
 * пациента), вперёд (dz), выше-ниже (dy), поворот вокруг вертикали (yaw) и насколько выдвинуты передние зубы
 * верхней (eU) и нижней (eL) челюсти — минус значит «утоплены».
 */
export interface BitePose {
  dx: number
  dy: number
  dz: number
  yaw: number
  eU: number
  eL: number
  /** Верхняя челюсть справа у пациента сужена: жевательные зубы этой стороны сдвинуты к середине (перекрёстный). */
  cU: number
}

export const BITE_POSES: Record<BiteType, BitePose> = {
  // Верхние резцы перекрывают нижние примерно на треть (2–3 мм) и стоят чуть впереди; боковые — бугор в ямку
  normal: { dx: 0, dy: 0, dz: 0, yaw: 0, eU: 0.06, eL: 0.06, cU: 0 },
  // Перекрытие больше половины коронки: нижних резцов почти не видно
  deep: { dx: 0, dy: 0, dz: -0.06, yaw: 0, eU: 0.26, eL: 0.26, cU: 0 },
  // Передние зубы не достают друг до друга — щель; смыкаются только жевательные
  open: { dx: 0, dy: 0, dz: 0, yaw: 0, eU: -0.24, eL: -0.24, cU: 0 },
  // II класс: нижняя челюсть отстаёт на полбугра и больше — большая «ступенька» между резцами
  distal: { dx: 0, dy: 0, dz: -0.6, yaw: 0, eU: 0.12, eL: 0.12, cU: 0 },
  // III класс: нижняя впереди — нижние резцы перед верхними
  mesial: { dx: 0, dy: 0, dz: 0.55, yaw: 0, eU: 0.04, eL: 0.04, cU: 0 },
  // Перекрёстный (односторонний): верхняя челюсть справа у пациента узкая, нижняя чуть уходит в ту же сторону —
  // справа нижние жевательные зубы оказываются снаружи верхних, середины между резцами не совпадают
  cross: { dx: -0.24, dy: 0, dz: 0, yaw: 0, eU: 0.04, eL: 0.04, cU: 0.4 },
}

/** Ось раскрытия — у суставов (за последними зубами, чуть выше плоскости смыкания). */
export const HINGE = { y: 0.7, z: -8.2 } as const
/** Насколько поднять нижнюю челюсть из «разведённого» положения модели, чтобы зубы сомкнулись (+ бугры в ямки). */
export const CLOSE_DY = 2 * JAW_GAP + 0.17
/** Раскрыто: нижняя челюсть ниже сомкнутой на столько и повёрнута вокруг суставов на столько (радианы). */
export const OPEN_DY = 0.55
export const OPEN_PITCH = 0.055

/** Полное положение: вид прикуса и насколько сомкнуты зубы (0 — раскрыты, 1 — сомкнуты). */
export interface JawPose extends BitePose {
  closed: number
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function lerpPose(a: JawPose, b: JawPose, t: number): JawPose {
  return {
    dx: lerp(a.dx, b.dx, t), dy: lerp(a.dy, b.dy, t), dz: lerp(a.dz, b.dz, t), yaw: lerp(a.yaw, b.yaw, t),
    eU: lerp(a.eU, b.eU, t), eL: lerp(a.eL, b.eL, t), cU: lerp(a.cU, b.cU, t), closed: lerp(a.closed, b.closed, t),
  }
}

export function poseOf(bite: BiteType, closed: boolean): JawPose {
  return { ...BITE_POSES[bite], closed: closed ? 1 : 0 }
}

/** Плавно: медленно в начале и в конце. */
export function ease(k: number): number {
  const t = Math.min(1, Math.max(0, k))
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

/**
 * Насколько зуб «передний» (0…1) по положению на дуге (z — вперёд): резцы и клыки — 1, премоляры — наполовину,
 * моляры — 0. Плавно, чтобы десна гнулась без ступенек.
 */
export function anteriorWeight(z: number): number {
  const t = Math.min(1, Math.max(0, (z + 0.6) / -2.0))
  return 1 - t * t * (3 - 2 * t)
}

/** Сдвиг по высоте точки зуба или десны от выдвижения передних зубов: верхние идут вниз, нижние — вверх. */
export function anteriorShift(z: number, upper: boolean, pose: BitePose): number {
  const w = anteriorWeight(z)
  return upper ? -pose.eU * w : pose.eL * w
}

/** Сдвиг по x точки верхней челюсти при сужении справа у пациента (x < 0): жевательные — к середине, резцы на месте. */
export function upperSideShift(x: number, z: number, pose: BitePose): number {
  if (!pose.cU || x >= 0) return 0
  return pose.cU * (1 - anteriorWeight(z)) * Math.min(1, -x / 0.8)
}

/** Движение нижней челюсти целиком: сдвиг (dx, dy, dz) и повороты вокруг оси суставов (pitch) и вертикали (yaw). */
export function lowerMotion(pose: JawPose): { dx: number; dy: number; dz: number; pitch: number; yaw: number } {
  const k = pose.closed
  return {
    dx: pose.dx,
    dy: k * (CLOSE_DY + pose.dy) + (1 - k) * (CLOSE_DY - OPEN_DY),
    dz: pose.dz,
    pitch: (1 - k) * OPEN_PITCH,
    yaw: pose.yaw * k,
  }
}

/**
 * Точка нижней челюсти (в исходных координатах модели) → куда она попадёт в положении pose. Тот же порядок, что у
 * матрицы в jawScene: повернуть вокруг суставов (сначала раскрытие, потом вбок), затем сдвинуть.
 */
export function lowerPoint([x, y, z]: readonly [number, number, number], pose: JawPose): [number, number, number] {
  const m = lowerMotion(pose)
  let py = y - HINGE.y, pz = z - HINGE.z
  // Раскрытие: поворот вокруг x (передний край уходит вниз)
  const c = Math.cos(m.pitch), s = Math.sin(m.pitch)
  const ry = py * c - pz * s, rz = py * s + pz * c
  py = ry; pz = rz
  // Вбок: поворот вокруг вертикали
  const cy = Math.cos(m.yaw), sy = Math.sin(m.yaw)
  const px = x * cy + pz * sy
  pz = -x * sy + pz * cy
  return [px + m.dx, py + HINGE.y + m.dy, pz + HINGE.z + m.dz]
}

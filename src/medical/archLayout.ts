import { isPrimaryTooth } from './dentition'
import { isMirrored, isUpperJaw, spriteShape, type SpriteShape } from './toothSprites'

/**
 * Геометрия «Дуги» (вид зубов сверху, вдоль челюсти): где стоит каждый зуб, куда он повёрнут и какого он размера.
 * Чистые функции, без React — их проверяют тесты и рисует ToothArch.
 *
 * Единицы — миллиметры зубного ряда (примерно). Ширина зуба (мезио-дистальная) — по анатомическим таблицам, но
 * «сжата» к средней ({@link displayWidth}): иначе нижний резец (5 мм) на телефоне — меньше пальца, а моляр (11 мм) —
 * вдвое больше его. Пропорции читаются, а нажать можно любой.
 *
 * Дуга — как на бумажной окклюзионной схеме и у владельца на референсе: верхняя — «∩» (резцы сверху, моляры внизу
 * по бокам), нижняя — «U» (резцы снизу). Правая сторона пациента — слева на экране, как в формуле «Ряды».
 */

/** Анатомическая мезио-дистальная ширина, мм: [верхний, нижний] по месту в четверти 1…8 (молочные — 1…5). */
const PERMANENT_MM: Record<number, [number, number]> = {
  1: [8.5, 5.2], 2: [6.6, 5.7], 3: [7.6, 6.8], 4: [7.0, 7.0], 5: [6.6, 7.1], 6: [10.2, 11.0], 7: [9.2, 10.4], 8: [8.6, 10.0],
}
const PRIMARY_MM: Record<number, [number, number]> = {
  1: [6.5, 4.2], 2: [5.2, 4.7], 3: [6.9, 5.4], 4: [7.2, 7.7], 5: [8.8, 9.8],
}

/** Ширина зуба по анатомии, мм. */
export function toothWidthMm(n: number): number {
  const table = isPrimaryTooth(n) ? PRIMARY_MM : PERMANENT_MM
  const pair = table[n % 10] ?? [7, 7]
  return isUpperJaw(n) ? pair[0] : pair[1]
}

const MEAN = 7.6
/** Ширина на экране: анатомия, сжатая к средней (корень) — резец не крошечный, моляр не огромный. */
export function displayWidth(n: number): number {
  return MEAN * Math.pow(toothWidthMm(n) / MEAN, 0.5)
}

/**
 * Где на картинке вида сверху (top.webp, клетка 200 × 200 px) сам зуб: x, y, ширина, глубина. Мерили по
 * непрозрачности картинки; у верхнего моляра — без выступающих корней, у нижнего коронка шире клетки.
 * Перерисовали спрайты (scripts/tooth-sprites.mjs) — перемерить.
 */
export const TOP_BOX: Record<SpriteShape, [number, number, number, number]> = {
  incisorUpperCentral: [34, 49, 132, 101],
  incisorUpperLateral: [42, 53, 116, 94],
  canineUpper: [40, 42, 121, 114],
  premolarUpper: [47, 35, 106, 128],
  molarUpper: [12, 20, 178, 168],
  incisorLower: [58, 52, 84, 95],
  canineLower: [45, 45, 109, 111],
  premolarLower: [47, 46, 106, 119],
  molarLower: [0, 30, 200, 150],
}

export type ArchTooth = {
  n: number
  /** центр зуба */
  x: number; y: number
  /** ширина (вдоль дуги) и глубина (щека → язык) на экране */
  w: number; d: number
  /** поворот картинки, градусы: щёчная сторона картинки смотрит наружу дуги */
  angle: number
  /** зеркалить картинку (зубы чётных четвертей) */
  mirror: boolean
  /** наружная нормаль (единичная) и касательная к середине ряда */
  nx: number; ny: number
  /** подпись номера */
  lx: number; ly: number
  /** область нажатия — клин поперёк дуги, от нёба до подписи */
  hit: string
}

export type ArchJaw = {
  upper: boolean
  /** зубы слева направо на экране (как в ряду формулы) */
  teeth: ArchTooth[]
  /** линия дуги (по центрам зубов) — для десны */
  curve: string
  /** закрытая фигура нёба / дна рта внутри дуги */
  palate: string
  /** толщина десны */
  gum: number
  /** середина дуги (подпись «Верхняя челюсть») и где писать «ПРАВАЯ / ЛЕВАЯ» */
  cx: number; cy: number
  /** полуширина свободного места внутри дуги (между зубами сторон) — подпись не должна наезжать на зубы */
  inner: number
  box: { x: number; y: number; w: number; h: number }
}

const GAP = 0.8 // зазор между соседними зубами, мм
const A_END = (100 * Math.PI) / 180 // дуга идёт чуть дальше 90° — моляры слегка сходятся назад
const STEPS = 480

/**
 * Точка дуги при параметре t ∈ [0, A_END] для правой стороны пациента (слева на экране), центр дуги в (0, 0):
 * x = −a·sin t, y = −b·cos t, но передний участок чуть площе эллипса (степень 0,8 у косинуса) — у настоящей
 * челюсти резцы стоят широкой дугой, а не клином.
 */
function rawPoint(t: number, a: number, b: number): [number, number] {
  const c = Math.cos(t)
  return [-a * Math.sin(t), -b * Math.sign(c) * Math.pow(Math.abs(c), 0.8)]
}

/** Таблица «параметр → длина дуги» при a = ratio, b = 1 (масштабируем потом). */
function arcTable(ratio: number): { t: number[]; s: number[] } {
  const t: number[] = [0]
  const s: number[] = [0]
  let [px, py] = rawPoint(0, ratio, 1)
  for (let i = 1; i <= STEPS; i++) {
    const ti = (A_END * i) / STEPS
    const [x, y] = rawPoint(ti, ratio, 1)
    t.push(ti)
    s.push(s[i - 1]! + Math.hypot(x - px, y - py))
    px = x
    py = y
  }
  return { t, s }
}

const TABLES = new Map<number, { t: number[]; s: number[] }>()
function table(ratio: number) {
  let tab = TABLES.get(ratio)
  if (!tab) {
    tab = arcTable(ratio)
    TABLES.set(ratio, tab)
  }
  return tab
}

/** Параметр t по длине дуги s (в единицах таблицы). */
function paramAt(tab: { t: number[]; s: number[] }, s: number): number {
  const { t, s: ss } = tab
  if (s <= 0) return 0
  let lo = 0
  let hi = ss.length - 1
  if (s >= ss[hi]!) return t[hi]! + (s - ss[hi]!) * 0.01
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (ss[mid]! < s) lo = mid
    else hi = mid
  }
  const f = (s - ss[lo]!) / (ss[hi]! - ss[lo]!)
  return t[lo]! + f * (t[hi]! - t[lo]!)
}

/** Глубина зуба на экране по пропорциям его картинки сверху. */
export function displayDepth(n: number): number {
  const [, , bw, bh] = TOP_BOX[spriteShape(n)]
  return displayWidth(n) * (bh / bw)
}

const fmt = (v: number) => Math.round(v * 100) / 100

/**
 * Раскладка одной челюсти.
 * @param numbers зубы челюсти слева направо на экране (как в ряду формулы: 18…11, 21…28 или 48…41, 31…38)
 * @param upper верхняя — «∩», нижняя — «U»
 */
export function layoutJaw(numbers: readonly number[], upper: boolean): ArchJaw {
  // Правая сторона пациента (слева на экране): 1-я / 4-я / 5-я / 8-я четверти
  const isRight = (n: number) => [1, 4, 5, 8].includes(Math.floor(n / 10))
  const right = numbers.filter(isRight).sort((x, y) => (x % 10) - (y % 10))
  const left = numbers.filter((n) => !isRight(n)).sort((x, y) => (x % 10) - (y % 10))
  const primaryOnly = numbers.every(isPrimaryTooth)
  // Молочная дуга круглее: у ребёнка резцы стоят шире относительно длины ряда
  const ratio = primaryOnly ? 0.84 : upper ? 0.62 : 0.58
  const tab = table(ratio)
  // Длины сторон по центрам зубов: от середины до дальнего края последнего зуба
  const sideLen = (side: number[]) => side.reduce((sum, n) => sum + displayWidth(n) + GAP, 0)
  const total = Math.max(sideLen(right), sideLen(left), 1)
  // Масштаб: вся сторона ряда — до A_END
  const scale = total / tab.s[tab.s.length - 1]!
  const a = ratio * scale
  const b = scale
  const ySign = upper ? 1 : -1

  /** Точка, нормаль и касательная на расстоянии s от середины; sideSign −1 — слева на экране. */
  const at = (s: number, sideSign: number) => {
    const t = paramAt(tab, s / scale)
    const [rx, ry] = rawPoint(t, a, b)
    const [rx2, ry2] = rawPoint(t + 1e-3, a, b)
    // Касательная от середины наружу (к молярам), в «левоэкранных» координатах
    let tx = rx2 - rx
    let ty = ry2 - ry
    const len = Math.hypot(tx, ty) || 1
    tx /= len
    ty /= len
    // Наружная нормаль для левой (на экране) половины: касательная, повёрнутая против часовой (−ty, tx)·(−1)
    let nx = ty
    let ny = -tx
    // проверка: в передней точке нормаль смотрит вверх (−y) — от центра
    if (nx * rx + ny * ry < 0) {
      nx = -nx
      ny = -ny
    }
    const x = rx * (sideSign < 0 ? 1 : -1)
    const y = ry * ySign
    return { x, y, nx: nx * (sideSign < 0 ? 1 : -1), ny: ny * ySign }
  }

  const teeth = new Map<number, ArchTooth>()
  let maxDepth = 0
  for (const [side, sign] of [[right, -1], [left, 1]] as const) {
    let s = GAP / 2
    for (const n of side) {
      const w = displayWidth(n)
      const d = displayDepth(n)
      maxDepth = Math.max(maxDepth, d)
      const c = at(s + w / 2, sign)
      const e0 = at(s - GAP / 2, sign)
      const e1 = at(s + w + GAP / 2, sign)
      const em = at(s + w / 2, sign)
      s += w + GAP
      // Картинка: у верхнего зуба щёчная сторона — вверху (−y), у нижнего — внизу (+y)
      const normalDeg = (Math.atan2(c.ny, c.nx) * 180) / Math.PI
      const angle = normalDeg - (isUpperJaw(n) ? -90 : 90)
      const inner = d / 2 + 7 // нажатие захватывает и нёбо у зуба — палец не промахнётся
      const outer = d / 2 + 8.2
      const p = (q: { x: number; y: number; nx: number; ny: number }, r: number) => `${fmt(q.x + q.nx * r)},${fmt(q.y + q.ny * r)}`
      const hit = `M${p(e0, -inner)}L${p(e0, outer)}L${p(em, outer + 0.4)}L${p(e1, outer)}L${p(e1, -inner)}Z`
      const lr = d / 2 + 3.9
      teeth.set(n, {
        n, x: fmt(c.x), y: fmt(c.y), w: fmt(w), d: fmt(d), angle: fmt(angle), mirror: isMirrored(n),
        nx: fmt(c.nx), ny: fmt(c.ny), lx: fmt(c.x + c.nx * lr), ly: fmt(c.y + c.ny * lr), hit,
      })
    }
  }
  const ordered = numbers.map((n) => teeth.get(n)!).filter(Boolean)

  // Линия дуги: от дальнего зуба слева через середину к дальнему справа (чуть дальше — десна за последним зубом)
  const end = total + 1.2
  const pts: string[] = []
  const N = 60
  for (let i = N; i >= 0; i--) {
    const q = at((end * i) / N, -1)
    pts.push(`${fmt(q.x)},${fmt(q.y)}`)
  }
  for (let i = 1; i <= N; i++) {
    const q = at((end * i) / N, 1)
    pts.push(`${fmt(q.x)},${fmt(q.y)}`)
  }
  const curve = `M${pts.join('L')}`
  // Нёбо (у нижней — дно рта): внутри дуги, сзади не по прямой, а мягкой вогнутой линией к середине
  const back = at(end, 1)
  const palate = `${curve}Q0 ${fmt(back.y - ySign * b * 0.42)} ${pts[0]}Z`

  // Рамка: зубы, подписи и десна с запасом
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const t of ordered) {
    const r = Math.max(t.w, t.d) / 2 + 1
    x0 = Math.min(x0, t.x - r, t.lx - 3)
    x1 = Math.max(x1, t.x + r, t.lx + 3)
    y0 = Math.min(y0, t.y - r, t.ly - 3)
    y1 = Math.max(y1, t.y + r, t.ly + 3)
  }
  if (!ordered.length) {
    x0 = -10; y0 = -10; x1 = 10; y1 = 10
  }
  const pad = 0.6
  return {
    upper, teeth: ordered, curve, palate, gum: fmt(maxDepth + 4.5),
    cx: 0, cy: fmt((upper ? -b * 0.2 : b * 0.2)), inner: fmt(a - maxDepth / 2 - 1),
    box: { x: fmt(x0 - pad), y: fmt(y0 - pad), w: fmt(x1 - x0 + 2 * pad), h: fmt(y1 - y0 + 2 * pad) },
  }
}

/** Расчёт ТРГ: точки на боковом снимке и углы. Координаты — в долях ширины снимка, y вниз. */
export type Point = readonly [number, number]
export type Points = Partial<Record<Code, Point>>

export const LANDMARKS = [
  { code: 'S', title: 'S — седло', where: 'середина турецкого седла' },
  { code: 'N', title: 'N — назион', where: 'самая передняя точка лобно-носового шва' },
  { code: 'Or', title: 'Or — орбитале', where: 'самая нижняя точка края глазницы' },
  { code: 'Po', title: 'Po — порион', where: 'верхний край наружного слухового прохода' },
  { code: 'A', title: 'A — субспинале', where: 'самая вогнутая точка верхней челюсти спереди' },
  { code: 'B', title: 'B — супраментале', where: 'самая вогнутая точка нижней челюсти спереди' },
  { code: 'Gn', title: 'Gn — гнатион', where: 'передненижняя точка подбородка' },
  { code: 'Me', title: 'Me — ментон', where: 'самая нижняя точка подбородка' },
  { code: 'Go', title: 'Go — гонион', where: 'угол нижней челюсти' },
  { code: 'U1', title: 'Верхний резец — край', where: 'режущий край верхнего центрального резца' },
  { code: 'U1r', title: 'Верхний резец — корень', where: 'верхушка корня верхнего центрального резца' },
  { code: 'L1', title: 'Нижний резец — край', where: 'режущий край нижнего центрального резца' },
  { code: 'L1r', title: 'Нижний резец — корень', where: 'верхушка корня нижнего центрального резца' },
] as const

export type Code = (typeof LANDMARKS)[number]['code']

const DEG = 180 / Math.PI

type Vec = readonly [number, number]
const vec = (from: Point, to: Point): Vec => [to[0] - from[0], to[1] - from[1]]
const cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1]

/** Угол между направлениями, 0…180°. */
const angle = (a: Vec, b: Vec) => Math.abs(Math.atan2(cross(a, b), dot(a, b))) * DEG

/** Нормы: Штейнер (SNA, SNB, ANB, SN–GoGn, резцы, межрезцовый) и треугольник Твида (FMA, IMPA, FMIA). */
export const NORMS = {
  SNA: { title: 'SNA', norm: 82, from: 80, to: 84, more: 'верхняя челюсть кпереди', less: 'верхняя челюсть кзади' },
  SNB: { title: 'SNB', norm: 80, from: 78, to: 82, more: 'нижняя челюсть кпереди', less: 'нижняя челюсть кзади' },
  ANB: { title: 'ANB', norm: 2, from: 1, to: 5, more: 'склонность ко II классу', less: 'склонность к III классу' },
  SNGoGn: { title: 'SN–GoGn', norm: 32, more: 'тип роста ближе к вертикальному', less: 'тип роста ближе к горизонтальному' },
  FMA: { title: 'FMA', norm: 25, from: 16, to: 35, more: 'тип роста ближе к вертикальному', less: 'тип роста ближе к горизонтальному' },
  IMPA: { title: 'IMPA', norm: 90, from: 85, to: 95, more: 'нижние резцы наклонены вперёд', less: 'нижние резцы наклонены назад' },
  FMIA: { title: 'FMIA', norm: 65, more: '', less: '' },
  U1NA: { title: 'Верхний резец к NA', norm: 22, more: 'верхние резцы наклонены вперёд', less: 'верхние резцы наклонены назад' },
  L1NB: { title: 'Нижний резец к NB', norm: 25, more: 'нижние резцы наклонены вперёд', less: 'нижние резцы наклонены назад' },
  U1L1: { title: 'Межрезцовый угол', norm: 131, more: 'резцы стоят круче', less: 'резцы сильнее наклонены вперёд' },
} as const satisfies Record<string, { title: string; norm: number; from?: number; to?: number; more: string; less: string }>

export type Measure = keyof typeof NORMS

export interface Row { key: Measure; title: string; value: number; norm: string; note: string; off: boolean }

/** Углы, для которых хватает точек. */
export function angles(p: Points): Partial<Record<Measure, number>> {
  const { S, N, A, B, Po, Or, Go, Gn, Me, U1, U1r, L1, L1r } = p
  const out: Partial<Record<Measure, number>> = {}
  // Лицом вправо или влево: наклон резцов вперёд — со знаком плюс на любом снимке
  const face = S && N ? Math.sign(N[0] - S[0]) || 1 : 1
  if (S && N && A) out.SNA = angle(vec(N, S), vec(N, A))
  if (S && N && B) out.SNB = angle(vec(N, S), vec(N, B))
  if (out.SNA != null && out.SNB != null) out.ANB = out.SNA - out.SNB
  if (S && N && Go && Gn) out.SNGoGn = angle(vec(S, N), vec(Go, Gn))
  if (Po && Or && Go && Me) out.FMA = angle(vec(Po, Or), vec(Go, Me))
  if (L1 && L1r && Go && Me) out.IMPA = angle(vec(Me, Go), vec(L1r, L1))
  if (out.FMA != null && out.IMPA != null) out.FMIA = 180 - out.FMA - out.IMPA
  if (S && N && A && U1 && U1r) {
    const axis = vec(U1r, U1)
    out.U1NA = angle(vec(N, A), axis) * (cross(vec(N, A), axis) * face <= 0 ? 1 : -1)
  }
  if (S && N && B && L1 && L1r) {
    const axis = vec(L1r, L1)
    out.L1NB = angle(vec(B, N), axis) * (cross(vec(B, N), axis) * face >= 0 ? 1 : -1)
  }
  if (U1 && U1r && L1 && L1r) out.U1L1 = angle(vec(U1, U1r), vec(L1, L1r))
  return out
}

export const degText = (n: number) => `${String(Math.round(n * 10) / 10).replace('.', ',').replace('-', '−')}°`

/** Строки итога: значение, норма и словами — куда отклонение. Без границ нормы отклонение показываем без оценки. */
export function rows(p: Points): Row[] {
  const got = angles(p)
  return (Object.keys(NORMS) as Measure[]).flatMap((key) => {
    const value = got[key]
    if (value == null) return []
    const n: { title: string; norm: number; from?: number; to?: number; more: string; less: string } = NORMS[key]
    const bounded = n.from != null && n.to != null
    const shown = Math.round(value * 10) / 10
    const off = bounded && (shown < n.from! || shown > n.to!)
    const diff = Math.round((shown - n.norm) * 10) / 10
    const side = diff > 0 ? n.more : n.less
    return [{
      key, title: n.title, value, off,
      norm: bounded ? `${n.from}–${n.to}°` : `${n.norm}°`,
      note: bounded ? (off ? side : 'в норме') : diff === 0 ? '' : `на ${degText(Math.abs(diff))} ${diff > 0 ? 'больше' : 'меньше'}${side ? ` — ${side}` : ''}`,
    }]
  })
}

/** Линии поверх снимка: плоскости и оси, для которых стоят обе точки. */
export const LINES: readonly (readonly [Code, Code])[] = [
  ['S', 'N'], ['N', 'A'], ['N', 'B'], ['Po', 'Or'], ['Go', 'Gn'], ['Go', 'Me'], ['U1', 'U1r'], ['L1', 'L1r']]

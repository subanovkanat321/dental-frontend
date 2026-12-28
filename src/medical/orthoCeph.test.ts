import { angles, rows, type Point, type Points } from './orthoCeph'

/** Череп «по норме», построенный из углов: SNA 82, SNB 80, резцы 22 и 25 — межрезцовый обязан выйти 131. */
const rad = (d: number) => (d * Math.PI) / 180
const go = (from: Point, deg: number, len: number): Point => [from[0] + Math.cos(rad(deg)) * len, from[1] + Math.sin(rad(deg)) * len]
// Направления в градусах: 0 — вперёд, 90 — вниз. SN горизонтальна, лицо вправо
const S: Point = [0.3, 0.3]
const N: Point = [0.7, 0.3]
const A = go(N, 180 - 82, 0.4)
const B = go(N, 180 - 80, 0.65)
const U1r: Point = [0.62, 0.62]
const L1r: Point = [0.58, 0.95]
const Go: Point = [0.35, 0.85]
const NORM: Points = {
  S, N, A, B, Go, Gn: go(Go, 32, 0.35), Me: go(Go, 32, 0.33), Po: [0.25, 0.4], Or: go([0.25, 0.4], 7, 0.4),
  U1r, U1: go(U1r, 180 - 82 - 22, 0.12), L1r, L1: go(L1r, 180 - 80 + 180 + 25, 0.12),
}

test('углы по норме: SNA 82, SNB 80, ANB 2, резцы 22 и 25, межрезцовый 131', () => {
  const a = angles(NORM)
  const want = { SNA: 82, SNB: 80, ANB: 2, SNGoGn: 32, FMA: 25, U1NA: 22, L1NB: 25, U1L1: 131 }
  for (const [k, v] of Object.entries(want)) expect(a[k as keyof typeof a], k).toBeCloseTo(v, 5)
  // Треугольник Твида всегда даёт 180
  expect(a.FMA! + a.IMPA! + a.FMIA!).toBeCloseTo(180, 5)
})

test('лицом влево и наклонённый снимок — те же углы; резцы назад — с минусом', () => {
  const mirror = Object.fromEntries(Object.entries(NORM).map(([k, p]) => [k, [1 - p[0], p[1]]])) as Points
  const turn = Object.fromEntries(Object.entries(NORM).map(([k, [x, y]]) =>
    [k, [x * Math.cos(rad(12)) - y * Math.sin(rad(12)), x * Math.sin(rad(12)) + y * Math.cos(rad(12))]])) as Points
  const a = angles(NORM)
  for (const other of [angles(mirror), angles(turn)]) for (const k of Object.keys(a) as (keyof typeof a)[]) expect(other[k], k).toBeCloseTo(a[k]!, 5)
  expect(angles({ ...NORM, U1: go(U1r, 180 - 82 + 8, 0.12) }).U1NA).toBeCloseTo(-8, 5)
})

test('итог словами: II класс, без точек — строк нет', () => {
  expect(rows({})).toEqual([])
  const back = rows({ S, N, A, B: go(N, 180 - 75, 0.65) })
  expect(back.map((r) => [r.title, r.note])).toEqual([
    ['SNA', 'в норме'], ['SNB', 'нижняя челюсть кзади'], ['ANB', 'склонность ко II классу']])
})

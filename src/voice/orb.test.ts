import { hexRgb, orbTarget } from './orbMath'

test('цвет шара из переменной темы: «#3CC6B9» с пробелами — тройка чисел; не цвет — запасной', () => {
  expect(hexRgb(' #3CC6B9 ', [0, 0, 0])).toEqual([60, 198, 185])
  expect(hexRgb('8C82FF', [0, 0, 0])).toEqual([140, 130, 255])
  expect(hexRgb('', [1, 2, 3])).toEqual([1, 2, 3])
  expect(hexRgb('teal', [1, 2, 3])).toEqual([1, 2, 3])
})

test('движение шара: измеренная громкость важнее придуманной; думает — ровно; на паузе — почти неподвижен', () => {
  expect(orbTarget('idle', 0.9, 3)).toBe(0.05)
  // Думает — громкость ни при чём
  expect(orbTarget('thinking', 0.9, 3)).toBe(0.22)
  // Слушает и отвечает по измеренной громкости, но не замирает совсем и не выходит за 1
  expect(orbTarget('listening', 0.5, 3)).toBe(0.5)
  expect(orbTarget('speaking', 0, 3)).toBe(0.08)
  expect(orbTarget('speaking', 7, 3)).toBe(1)
  // Мерить нечем (голос устройства, распознавание браузера) — шар всё равно живой: значение меняется со временем, в пределах 0…1
  const speaking = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => orbTarget('speaking', null, t))
  expect(new Set(speaking).size).toBeGreaterThan(3)
  for (const t of [0, 0.7, 1.9, 4.2, 9.5]) {
    for (const st of ['listening', 'speaking'] as const) {
      const value = orbTarget(st, null, t)
      expect(value).toBeGreaterThan(0)
      expect(value).toBeLessThan(1)
    }
  }
})

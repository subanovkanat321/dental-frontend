import { clampMove, lookAround } from './engine/moveLimits'

const area = { x0: 0, x1: 800, y0: 0, y1: 300 }

test('челюсть двигается до края свободного места и не дальше', () => {
  const box = { x0: 300, x1: 500, y0: 100, y1: 200 }
  expect(clampMove({ x: 120, y: -40 }, box, area)).toEqual({ x: 120, y: -40 })
  expect(clampMove({ x: 9999, y: 9999 }, box, area)).toEqual({ x: 300, y: 100 })
  expect(clampMove({ x: -9999, y: -9999 }, box, area)).toEqual({ x: -300, y: -100 })
})

test('места нет — всё равно чуть сдвигается, но почти не обрезается', () => {
  const box = { x0: 300, x1: 500, y0: 0, y1: 300 }
  expect(clampMove({ x: 0, y: 200 }, box, area)).toEqual({ x: 0, y: 36 })
  expect(clampMove({ x: 0, y: -200 }, box, area)).toEqual({ x: 0, y: -36 })
})

test('целиком в кадре — двигается на экране; приблизили — камера идёт вдоль челюсти', () => {
  expect(lookAround(0.7)).toBe(0)
  expect(lookAround(1)).toBe(0)
  expect(lookAround(1.4)).toBeGreaterThan(0)
  expect(lookAround(3)).toBe(1)
})

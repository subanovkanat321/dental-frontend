import { at, installAt, needsHasPolyfill } from './legacy'

/** Запас .at() для Chrome < 92 — сам по себе и как его ставит installAt (встроенный в тестах не трогаем: на нём держится Vitest). */
test('at(): с начала, с конца, мимо — undefined; у строки и типизированного массива так же', () => {
  expect(at.call([1, 2, 3], -1)).toBe(3)
  expect(at.call([1, 2, 3], 0)).toBe(1)
  expect(at.call([1, 2, 3], 1.7)).toBe(2)
  expect(at.call([1, 2, 3], 5)).toBeUndefined()
  expect(at.call([1, 2, 3], -4)).toBeUndefined()
  expect(at.call([], -1)).toBeUndefined()
  expect(at.call('abc', -2)).toBe('b')
  expect(at.call(new Uint8Array([7, 8]), -1)).toBe(8)
})

test('installAt: ставит .at() только где его нет, неперечисляемым', () => {
  class Old { length = 2; 0 = 'a'; 1 = 'b' }
  const own = () => 'своё'
  class New { at = own }
  Object.defineProperty(New.prototype, 'at', { value: own })
  installAt([Old, New])
  expect((new Old() as unknown as { at: (i: number) => string }).at(-1)).toBe('b')
  expect(Object.keys(Old.prototype)).not.toContain('at')
  expect(Object.getOwnPropertyDescriptor(New.prototype, 'at')?.value).toBe(own)
})

test('needsHasPolyfill: полифил :has() — только где браузер его не знает (Chrome < 105)', () => {
  expect(needsHasPolyfill({ supports: () => true })).toBe(false)
  expect(needsHasPolyfill({ supports: () => false })).toBe(true)
  expect(needsHasPolyfill({})).toBe(true)
  expect(needsHasPolyfill({ supports: () => { throw new Error('старый') } })).toBe(true)
})

import { expect, it } from 'vitest'

import { canalLines, evenNerve, evenTooth } from './engine/evenParts'
import { EVEN_NERVE } from './labels'

it('подпись «нерв» стоит на самом нерве, а нерв — под корнями', () => {
  const nerve = evenNerve('left')
  expect([...EVEN_NERVE].join(' ')).toBe(nerve[2]!.toArray().map((v) => v.toFixed(2)).join(' '))
  for (const [i, fdi] of [[1, 38], [2, 37], [3, 36]] as const) expect(nerve[i]!.y).toBeLessThan(evenTooth(fdi).apex[1])
})

it('у зуба с двумя корнями — два канала, оба сходятся к середине коронки', () => {
  // Два столбика-корня (низ), дальше — общий ствол
  const pos: number[] = []
  for (let y = -2; y <= 0; y += 0.04) for (let a = 0; a < 12; a++) {
    for (const x of y < -0.7 ? [-0.4, 0.4] : [0]) pos.push(x + Math.cos(a) * 0.1, y, Math.sin(a) * 0.1)
  }
  const lines = canalLines(pos, [0, 0, 0], 1, 2, 1)
  expect(lines).toHaveLength(2)
  for (const line of lines) {
    expect(Math.abs(line[0]!.x)).toBeLessThan(0.01)
    expect(Math.abs(line[line.length - 1]!.x)).toBeCloseTo(0.4, 1)
  }
})

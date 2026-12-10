import { expect, test } from 'vitest'

import { MAX_PIXELS, pixelRatioFor } from './sheetImage'

test('лист A4 — плотность ×2; длинный план — меньше, чтобы холст влез в предел iPhone', () => {
  expect(pixelRatioFor(794, 1123)).toBe(2)
  const ratio = pixelRatioFor(794, 9000)
  expect(ratio).toBeLessThan(2)
  expect(794 * ratio * 9000 * ratio).toBeLessThanOrEqual(MAX_PIXELS + 1)
})

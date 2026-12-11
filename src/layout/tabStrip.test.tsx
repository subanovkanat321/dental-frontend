import { act, renderHook } from '@testing-library/react'

import { useTabStrip } from './tabStrip'

/**
 * Раскрытый список вкладок («▾ Все вкладки» медкарты и пунктов «Настроек»): нажали вкладку — свернулся, и когда это уже
 * открытая вкладка (UX-проход 2026-12-11: раньше список оставался раскрытым поверх содержимого).
 */
test('close сворачивает раскрытый список и для уже открытой вкладки; другая вкладка — тоже свёрнуто', () => {
  const { result, rerender } = renderHook(({ active }) => useTabStrip(active), { initialProps: { active: 'teeth' } })
  expect(result.current.open).toBe(false)
  act(() => result.current.toggle())
  expect(result.current.open).toBe(true)
  // Нажали ту же вкладку «Зубы» в раскрытом списке
  act(() => result.current.close())
  expect(result.current.open).toBe(false)
  // Раскрыли и выбрали другую вкладку
  act(() => result.current.toggle())
  act(() => result.current.close())
  rerender({ active: 'plan' })
  expect(result.current.open).toBe(false)
})
